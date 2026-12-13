// Écran principal de l'app embarquée : inventaire, recettes, favoris, courses (refonte
// téléphone du 25/10 : écrans propres à l'app dans mobile/src/ui, onglets en bas, bouton ＋).
//
// La logique reprend app/[locale]/app/page.jsx (web) : chaque lecture/écriture Supabase est
// remplacée par la couche locale (mobile/src/data), chaque appel IA du serveur par un appel
// direct à Gemini avec la clé de l'utilisateur (ai/tasks.js + platform/gemini.js). Sans clé,
// l'app reste complète sans IA. La mémoire par article (data/memory.js) préremplit la saisie,
// le scan et courses → stock.
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { CATEGORIES, daysUntil } from "@/lib/categories";
import { currentMoment } from "@/lib/moments";
import {
  upsertById, createPendingWrite, splitRecipes, computeConsumeAction, aggregateMatched,
  scaleRecipeText, compressImage, applyDictationBatch,
} from "@/app/[locale]/app/lib";
import Toast from "@/app/[locale]/app/components/Toast";
import InventoryView from "../ui/InventoryView.jsx";
import AddSheet from "../ui/AddSheet.jsx";
import EditSheet from "../ui/EditSheet.jsx";
import ReviewSheet from "../ui/ReviewSheet.jsx";
import ShoppingView from "../ui/ShoppingView.jsx";
import FavoritesView from "../ui/FavoritesView.jsx";
import RecipesView from "../ui/RecipesView.jsx";
import CoachView from "../ui/CoachView.jsx";
import OwnRecipeSheet from "../ui/OwnRecipeSheet.jsx";
import BottomNav from "../ui/BottomNav.jsx";
import { aboveNav } from "../ui/layout.js";
import { btnPrimary, card } from "../ui/kit.js";
import { useAppContext } from "../App.jsx";
import { navigate, useBackHandler } from "../navigation.js";
import {
  listIngredients, addIngredient, updateIngredient, moveIngredients, finishIngredient,
  deleteIngredients, transferToStock, consumeIngredients, getIngredient,
} from "../data/inventory.js";
import { listShopping, addShopping, toggleShopping, removeShopping } from "../data/shopping.js";
import { listSavedRecipes, addSavedRecipe, deleteSavedRecipe } from "../data/recipes.js";
import { monthStats as readMonthStats } from "../data/events.js";
import { getSettings, setSetting } from "../data/settings.js";
import { listRecentMeals, addMealLog, deleteMealLog, mergeHealthMeals } from "../data/meals.js";
import { addDays, localDate } from "../data/rows.js";
import { enableReminders, reconcileReminders, reminderPermission, remindersEnabled } from "../platform/reminders.js";
import { recall, recallBarcode, knownNames, prefill } from "../data/memory.js";
import { scanBarcode } from "../platform/barcode.js";
import { lookupProduct } from "../platform/openfoodfacts.js";
import { parseRequest, parseResult, scanRequest, scanResult, recipesRequest, recipesResult, checkRequest, checkResult } from "../ai/tasks.js";
import { coachRequest, parseCoachResult } from "../ai/coach.js";
import { runGemini, hasGeminiKey } from "../platform/gemini.js";
import {
  healthAvailability, checkHealthPermissions, requestHealthPermissions,
  readHealthContext, writeNutritionRecord,
} from "../platform/healthConnect.js";

const PUSH_DISMISSED = "push-dismissed";
const COACH_CHAT_KEY = "myfrigo.coach.chat";
const TAB_KEY = "myfrigo.active.tab";

function loadCoachChat() {
  try {
    const raw = localStorage.getItem(COACH_CHAT_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

function loadActiveTab() {
  try {
    const t = sessionStorage.getItem(TAB_KEY);
    return ["inventory", "coach", "recipes", "favorites", "shopping"].includes(t) ? t : "inventory";
  } catch {
    return "inventory";
  }
}

export default function MainScreen() {
  const t = useTranslations("app");
  const tm = useTranslations("mobile");
  const tcat = useTranslations("categories");
  const { db, locale, tMobile } = useAppContext();

  const [loaded, setLoaded] = useState(false);
  const [inventory, setInventory] = useState([]);
  const [shopping, setShopping] = useState([]);
  const [savedRecipes, setSavedRecipes] = useState([]);
  const [customLocations, setCustomLocations] = useState([]);
  const [bilanCurrency, setBilanCurrency] = useState("CHF");
  const [monthStats, setMonthStats] = useState(null);
  const [tab, setTab] = useState(loadActiveTab);
  const [toast, setToast] = useState("");
  const [undoAction, setUndoAction] = useState(null);
  const [undoMessage, setUndoMessage] = useState("");
  const [pushState, setPushState] = useState("hidden");

  const [editItem, setEditItem] = useState(null);
  const [editDraft, setEditDraft] = useState(null);
  const [formSaving, setFormSaving] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [names, setNames] = useState([]);
  const [reviewNote, setReviewNote] = useState("");

  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState(new Set());
  const [movePicking, setMovePicking] = useState(false);
  const rowBusy = useRef(new Set());

  const [sname, setSname] = useState("");
  const [sqty, setSqty] = useState("");
  const shoppingBusy = useRef(false);
  const [scanItems, setScanItems] = useState(null);
  const [scanSaving, setScanSaving] = useState(false);
  const scanBusy = useRef(false);

  const [ownRecipeOpen, setOwnRecipeOpen] = useState(false);
  const [ownTitle, setOwnTitle] = useState("");
  const [ownContent, setOwnContent] = useState("");
  const [ownServings, setOwnServings] = useState(2);
  const [ownSaving, setOwnSaving] = useState(false);
  const [favServings, setFavServings] = useState({});
  const [expandedFav, setExpandedFav] = useState(null);

  // ── IA (clé Gemini de l'utilisateur) ──
  const [hasKey] = useState(() => hasGeminiKey());
  const [aiLoading, setAiLoading] = useState(false);
  const [dictText, setDictText] = useState("");
  const dictBatch = useRef(null);
  const dictBusy = useRef(false);
  const [scanLoading, setScanLoading] = useState(false);
  const [recipes, setRecipes] = useState("");
  const [selectedCuisines, setSelectedCuisines] = useState([]);
  const [selectedMoments, setSelectedMoments] = useState(() => currentMoment());
  const [persons, setPersons] = useState(1);
  const [wish, setWish] = useState("");
  const [singleRecipe, setSingleRecipe] = useState(false);
  const [batchCooking, setBatchCooking] = useState(false);
  const [drinkPairing, setDrinkPairing] = useState(false);
  const [strictStock, setStrictStock] = useState(false);
  const [saveMode, setSaveMode] = useState(false);
  const [saveTitle, setSaveTitle] = useState("");
  const [savePart, setSavePart] = useState(null);
  const [checkResults, setCheckResults] = useState({});
  const [checkLoading, setCheckLoading] = useState({});
  const [consumeSelection, setConsumeSelection] = useState({});
  const [inlineCheck, setInlineCheck] = useState(null);
  const [inlineCheckLoading, setInlineCheckLoading] = useState(false);
  const [inlineConsumeSelection, setInlineConsumeSelection] = useState(new Set());
  const inlineConsumeRejected = useRef(false);

  // ── Coach nutrition & Health Connect ──
  const [recentMeals, setRecentMeals] = useState([]);
  const [coachSettings, setCoachSettings] = useState({
    coach_prompt: "",
    coach_calorie_goal: null,
    coach_protein_goal: null,
    coach_auto_speak: false,
    coach_health_enabled: true,
  });
  const [healthAvailable, setHealthAvailable] = useState(false);
  const [healthPerms, setHealthPerms] = useState(null);
  const [healthContext, setHealthContext] = useState(null);
  const [coachMessages, setCoachMessages] = useState(loadCoachChat);
  const [coachLoading, setCoachLoading] = useState(false);

  useEffect(() => {
    try { sessionStorage.setItem(TAB_KEY, tab); } catch {}
  }, [tab]);

  useEffect(() => {
    try {
      if (coachMessages.length) localStorage.setItem(COACH_CHAT_KEY, JSON.stringify(coachMessages.slice(-30)));
      else localStorage.removeItem(COACH_CHAT_KEY);
    } catch {}
  }, [coachMessages]);

  const showToast = (msg) => setToast(msg);

  const [pendingWrites] = useState(() => createPendingWrite({
    onChange: (cancel) => setUndoAction(cancel ? () => () => {
      if (cancel()) setToast(t("toasts.undo"));
    } : null),
    onError: () => setToast(tm("save_error")),
  }));
  useEffect(() => () => pendingWrites.cancel(), [pendingWrites]);

  // App mise en arrière-plan : une suppression en attente d'annulation est
  // appliquée tout de suite plutôt que perdue si Android arrête le processus.
  useEffect(() => {
    const onHide = () => { if (document.visibilityState === "hidden") pendingWrites.flush(); };
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
  }, [pendingWrites]);

  const refreshStats = async () => setMonthStats(await readMonthStats(db));
  const refreshInventory = async () => setInventory(await listIngredients(db));
  // Après tout changement du stock : bilan et rappels de péremption à jour.
  const afterStockChange = () => {
    refreshStats().catch(() => {});
    knownNames(db).then(setNames).catch(() => {});
    reconcileReminders(db, tMobile);
  };

  // Erreur d'écriture : un article changé entre-temps recharge la liste et le dit.
  const failed = async (err) => {
    if (err?.code === "stock_changed") {
      showToast(tm("stock_changed"));
      await refreshInventory().catch(() => {});
    } else showToast(tm("save_error"));
  };

  useEffect(() => {
    let active = true;
    (async () => {
      const [inv, shop, recipes, settings, stats, meals] = await Promise.all([
        listIngredients(db), listShopping(db), listSavedRecipes(db), getSettings(db), readMonthStats(db), listRecentMeals(db, { days: 3, today: localDate() }),
      ]);
      if (!active) return;
      setInventory(inv);
      setShopping(shop);
      setSavedRecipes(recipes);
      setRecentMeals(meals);
      setCustomLocations(settings.custom_locations);
      setCoachSettings({
        coach_prompt: settings.coach_prompt,
        coach_calorie_goal: settings.coach_calorie_goal,
        coach_protein_goal: settings.coach_protein_goal,
        coach_auto_speak: settings.coach_auto_speak,
        coach_health_enabled: settings.coach_health_enabled,
      });
      if (settings.preferred_cuisines.length) setSelectedCuisines(settings.preferred_cuisines);
      setNames(await knownNames(db));
      setBilanCurrency(settings.bilan_currency);
      setMonthStats(stats);
      setLoaded(true);
      if (settings.coach_health_enabled) {
        healthAvailability().then(async (avail) => {
          if (!active) return;
          setHealthAvailable(avail.available);
          if (!avail.available) return;
          const perms = await checkHealthPermissions();
          if (!active) return;
          setHealthPerms(perms);
          if (perms.canReadWeight || perms.canReadSleep || perms.canReadActivity || perms.canReadNutrition) {
            const ctx = await readHealthContext();
            if (active) setHealthContext(ctx);
          }
        }).catch(() => {});
      }
      // Carte « Recevoir une notification » (celle du site) : proposée tant que
      // les rappels ne sont ni activés, ni refusés, ni écartés.
      let dismissed = false;
      try { dismissed = !!localStorage.getItem(PUSH_DISMISSED); } catch {}
      const permission = await reminderPermission();
      if (active && !dismissed && !remindersEnabled() && permission !== "denied" && permission !== "unavailable") setPushState("available");
    })().catch(() => active && showToast(tm("save_error")));
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db]);

  const enablePush = async () => {
    try {
      const result = await enableReminders(db, tMobile);
      setPushState("hidden");
      showToast(result === "granted" ? t("push.enabled_toast") : t("push.error_toast"));
    } catch {
      setPushState("hidden");
      showToast(t("push.error_toast"));
    }
  };

  // ── Stock ──
  const addItem = async (item, { silent = false } = {}) => {
    try {
      const row = await addIngredient(db, item);
      setInventory((prev) => upsertById(prev, row));
      if (!silent) showToast(t("toasts.added") + " " + row.name);
      afterStockChange();
      return row;
    } catch (err) {
      if (!silent) await failed(err);
      return null;
    }
  };

  // Onboarding 1-tap (même geste que le web) : trois articles d'exemple réels.
  const addExampleItems = async () => {
    const today = localDate();
    const examples = [
      { name: t("onboard.ex1"), quantity: "1l", location: "frigo", expiry: addDays(today, 4) },
      { name: t("onboard.ex2"), quantity: "500g", location: "congelateur", expiry: addDays(today, 90) },
      { name: t("onboard.ex3"), quantity: "500g", location: "placard", expiry: addDays(today, 365) },
    ];
    for (const it of examples) await addItem(it);
  };

  const startEdit = (item) => {
    setEditItem(item);
    setEditDraft({ name: item.name, quantity: item.quantity || "", location: item.location, expiry: item.expiry || null, expiry_estimated: !!item.expiry_estimated });
  };

  const closeEdit = () => {
    if (formSaving) return;
    setEditItem(null);
    setEditDraft(null);
  };

  const saveEdit = async () => {
    if (!editDraft?.name.trim() || formSaving) return;
    setFormSaving(true);
    try {
      const row = await updateIngredient(db, editItem, editDraft);
      setInventory((prev) => upsertById(prev, row));
      showToast(t("toasts.edited") + " " + row.name);
      setEditItem(null);
      setEditDraft(null);
      afterStockChange();
    } catch (err) {
      await failed(err);
    } finally {
      setFormSaving(false);
    }
  };

  // Ajout à la main (feuille ＋) : la feuille reste ouverte pour enchaîner.
  const manualAdd = async (item) => !!(await addItem({ ...item, location: item.location || "frigo" }));

  // Nom saisi → emplacement, quantité et date habituels (mémoire), sans écraser la saisie.
  const recallMemory = async (item, { replaceLocation = false } = {}) => {
    const memory = await recall(db, item.name).catch(() => null);
    if (!memory) return null;
    const base = replaceLocation ? { ...item, location: "" } : item;
    const filled = prefill(base, memory, { locations: Object.keys(allCategories) });
    if (!filled.location) filled.location = item.location;
    return filled;
  };

  // « Utilisé » : retiré du stock, journalisé, ajouté aux courses (une transaction).
  const removeItem = async (item) => {
    if (rowBusy.current.has(item.id)) return false;
    rowBusy.current.add(item.id);
    try {
      const { shopping: added } = await finishIngredient(db, item);
      setInventory((prev) => prev.filter((i) => i.id !== item.id));
      if (added.length) setShopping((prev) => added.reduce(upsertById, prev));
      showToast(t("toasts.removed_to_list", { name: item.name }));
      afterStockChange();
      return true;
    } catch (err) {
      await failed(err);
      return false;
    } finally {
      rowBusy.current.delete(item.id);
    }
  };

  const toggleSelect = (id) =>
    setSelected((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });

  // Suppression groupée avec « Annuler » pendant quelques secondes (comme le web).
  const removeSelected = () => {
    const ids = [...selected];
    const items = inventory.filter((i) => ids.includes(i.id));
    if (!items.length || pendingWrites.hasConflict(ids)) return;
    setSelected(new Set());
    setSelectMode(false);
    setMovePicking(false);
    setUndoMessage(t.has("toasts.pending_write") ? t("toasts.pending_write") : t("loading"));
    pendingWrites.schedule(async (isCurrent) => {
      try {
        await deleteIngredients(db, items);
        setInventory((prev) => prev.filter((i) => !ids.includes(i.id)));
        if (isCurrent()) showToast(t("toasts.deleted_bulk", { count: items.length }));
        afterStockChange();
        return true;
      } catch (err) {
        await failed(err);
        return false;
      }
    }, ids);
  };

  const moveSelected = async (newLocation) => {
    const ids = [...selected];
    try {
      const rows = await moveIngredients(db, ids, newLocation);
      setInventory((prev) => rows.reduce(upsertById, prev));
      const dest = allCategories[newLocation]?.label || unknownCategory.label;
      showToast(t("toasts.moved", { count: ids.length, dest }));
      setSelected(new Set());
      setSelectMode(false);
      setMovePicking(false);
    } catch (err) {
      await failed(err);
    }
  };

  const changeBilanCurrency = async (c) => {
    setBilanCurrency(c);
    await setSetting(db, "bilan_currency", c).catch(() => {});
  };

  // ── Courses ──
  const addToShopping = async (entries, { silent } = {}) => {
    try {
      const inserted = await addShopping(db, entries);
      if (inserted.length) setShopping((prev) => inserted.reduce(upsertById, prev));
      if (!silent) showToast(t("shopping.added_toast", { count: inserted.length }));
      return true;
    } catch (err) {
      if (!silent) await failed(err);
      return false;
    }
  };

  const handleShoppingAdd = async () => {
    if (!sname.trim() || shoppingBusy.current) return;
    shoppingBusy.current = true;
    try {
      if (await addToShopping([{ name: sname, quantity: sqty.trim() }])) {
        setSname("");
        setSqty("");
      }
    } finally {
      shoppingBusy.current = false;
    }
  };

  const toggleShoppingItem = async (item) => {
    if (rowBusy.current.has(item.id)) return;
    rowBusy.current.add(item.id);
    try {
      const row = await toggleShopping(db, item);
      setShopping((prev) => upsertById(prev, row));
    } catch (err) {
      await failed(err);
      setShopping(await listShopping(db));
    } finally {
      rowBusy.current.delete(item.id);
    }
  };

  const removeShoppingItem = async (id) => {
    try {
      await removeShopping(db, id);
      setShopping((prev) => prev.filter((s) => s.id !== id));
    } catch (err) {
      await failed(err);
    }
  };

  // Articles cochés → écran de vérification (même feuille que le web) → stock.
  // Courses cochées → feuille de vérification, préremplie avec l'emplacement et la durée
  // habituels de chaque article (sinon placard, sans date).
  const transferChecked = async () => {
    if (scanBusy.current) return;
    const checkedItems = shopping.filter((s) => s.checked);
    if (!checkedItems.length) return;
    const locations = Object.keys(allCategories);
    const items = [];
    let fromMemory = false;
    for (const s of checkedItems) {
      const base = { name: s.name, quantity: s.quantity, location: "", expiry: null, expiry_estimated: false, checked: true, shoppingId: s.id };
      const memory = await recall(db, s.name).catch(() => null);
      const filled = prefill(base, memory, { locations });
      if (memory) fromMemory = true;
      items.push({ ...filled, location: filled.location || "placard" });
    }
    setReviewNote(fromMemory ? tm("ui.memory_hint") : "");
    setScanItems(items);
  };

  const updateScanItem = (i, patch) =>
    setScanItems((prev) => prev.map((it, idx) => (idx === i ? { ...it, ...patch } : it)));

  const addScannedItems = async () => {
    if (scanBusy.current) return;
    scanBusy.current = true;
    setScanSaving(true);
    try {
      const items = scanItems || [];
      const chosen = items.filter((it) => it.checked && it.name.trim());
      const remaining = items.filter((it) => !(it.checked && it.name.trim()));
      const res = await transferToStock(db, chosen.map((it) => ({
        name: it.name.trim(), quantity: (it.quantity || "").trim(), location: it.location, expiry: it.expiry, expiry_estimated: it.expiry_estimated === true, shoppingId: it.shoppingId, barcode: it.barcode || null,
      })));
      setInventory((prev) => res.added.reduce(upsertById, prev));
      setShopping((prev) => prev.filter((s) => !res.removedShoppingIds.includes(s.id)));
      setScanItems(remaining.length ? remaining : null);
      showToast(t("toasts.added") + " (" + res.added.length + ")");
      afterStockChange();
    } catch (err) {
      await failed(err);
    } finally {
      scanBusy.current = false;
      setScanSaving(false);
    }
  };

  // ── Favoris et recettes perso ──
  const handleOwnRecipeSave = async () => {
    if (!ownContent.trim() || ownSaving) return;
    setOwnSaving(true);
    try {
      const row = await addSavedRecipe(db, { title: ownTitle.trim() || t("own_recipe.default_title"), content: ownContent, servings: ownServings });
      setSavedRecipes((prev) => [row, ...prev]);
      setOwnRecipeOpen(false);
      setOwnTitle("");
      setOwnContent("");
      setOwnServings(2);
      showToast(t("own_recipe.saved"));
    } catch {
      showToast(t("toasts.save_error"));
    } finally {
      setOwnSaving(false);
    }
  };

  const handleDeleteFav = async (id) => {
    try {
      await deleteSavedRecipe(db, id);
      setSavedRecipes((prev) => prev.filter((r) => r.id !== id));
      if (expandedFav === id) setExpandedFav(null);
      showToast(t("toasts.deleted_fav"));
    } catch (err) {
      await failed(err);
    }
  };

  const changeFavServings = (id, servings) => setFavServings((prev) => ({ ...prev, [id]: servings }));

  // ── IA ──
  const aiError = (e) => {
    const code = e?.code || e?.message;
    return tm(`ai.${["no_key", "bad_key", "quota_exceeded", "network", "text_too_long", "content_too_long"].includes(code) ? code : "failed"}`);
  };

  // Retrait dicté : même nom (insensible à la casse) → celui qui expire en premier ;
  // nom partiel → seulement s'il n'y a qu'un candidat (comme le web).
  const findInventoryMatch = (name) => {
    const n = (name || "").toLowerCase().trim();
    if (!n) return null;
    const soonestFirst = (a, b) => ((a.expiry || "9999") < (b.expiry || "9999") ? -1 : 1);
    const exact = inventory.filter((i) => i.name.toLowerCase().trim() === n).sort(soonestFirst);
    if (exact.length) return exact[0];
    const partial = inventory.filter((i) => {
      const inv = i.name.toLowerCase().trim();
      return inv.includes(n) || n.includes(inv);
    });
    return partial.length === 1 ? partial[0] : null;
  };

  // → true si tout a été appliqué (la feuille d'ajout se ferme).
  const handleDictation = async () => {
    if (!dictText.trim() || dictBusy.current) return false;
    dictBusy.current = true;
    setAiLoading(true);
    try {
      if (!dictBatch.current) {
        const today = localDate();
        const items = parseResult(await runGemini(parseRequest(dictText, today)), today);
        if (!items.length) throw Object.assign(new Error("empty"), { code: "empty" });
        dictBatch.current = { text: dictText, entries: items.map((item) => ({ item, done: false })) };
      }
      const batch = dictBatch.current;
      const result = await applyDictationBatch(batch, async (entry) => {
        if (entry.item.action !== "remove") {
          if (!entry.added) entry.added = await addIngredient(db, entry.item);
          setInventory((prev) => upsertById(prev, entry.added));
          return true;
        }
        if (!entry.target) entry.target = findInventoryMatch(entry.item.name);
        if (!entry.target) return false;
        const current = await getIngredient(db, entry.target.id);
        if (!current) return true; // déjà retiré
        const { shopping: added } = await finishIngredient(db, current);
        setInventory((prev) => prev.filter((i) => i.id !== current.id));
        if (added.length) setShopping((prev) => added.reduce(upsertById, prev));
        return true;
      });
      showToast(t("toasts.dict_summary", result));
      afterStockChange();
      if (!result.failed) {
        setDictText((current) => (current === batch.text ? "" : current));
        dictBatch.current = null;
        return true;
      }
      return false;
    } catch (e) {
      showToast(e?.code === "empty" ? t("toasts.parse_error") : aiError(e));
      return false;
    } finally {
      setAiLoading(false);
      dictBusy.current = false;
    }
  };

  // Photo du ticket ou des articles (IA) → feuille de vérification.
  // Accepte un File (<input>) ou un objet { mimeType, data } déjà compressé (caméra native).
  const onScanFile = async (mode, fileOrImage) => {
    if (scanLoading) return;
    setScanLoading(true);
    try {
      const image = fileOrImage?.data && fileOrImage?.mimeType ? fileOrImage : await compressImage(fileOrImage);
      const today = localDate();
      const items = scanResult(await runGemini(scanRequest(mode, locale, image)), today).map((it) => ({ ...it, checked: true }));
      if (!items.length) showToast(t("scan.none_found"));
      else {
        setAddOpen(false);
        setReviewNote("");
        setScanItems(items);
      }
    } catch (err) {
      showToast(aiError(err));
    } finally {
      setScanLoading(false);
    }
  };

  // Code-barres : la mémoire d'abord (déjà scanné, sans réseau), sinon Open Food Facts, puis
  // la mémoire par nom (emplacement et durée habituels) ; vérification avant ajout.
  const onBarcode = async () => {
    if (scanLoading) return;
    setScanLoading(true);
    try {
      const code = await scanBarcode();
      if (!code) return;
      const today = localDate();
      const locations = Object.keys(allCategories);
      const known = await recallBarcode(db, code);
      let item = { name: "", quantity: "", location: "", expiry: null, expiry_estimated: false, checked: true, barcode: code };
      let note = "";
      if (known) {
        item = prefill({ ...item, name: known.name }, known, { today, locations });
        note = tm("ui.barcode_known");
      } else {
        const product = await lookupProduct(code, locale);
        if (product) {
          item = { ...item, ...product, location: "" };
          const memory = await recall(db, product.name).catch(() => null);
          item = prefill(item, memory, { today, locations });
          if (!item.location) item.location = product.location;
        } else showToast(t("barcode.unknown_product"));
      }
      setAddOpen(false);
      setReviewNote(note);
      setScanItems([{ ...item, location: item.location || "placard" }]);
    } catch (err) {
      showToast(err?.code === "module_installing" ? tm("ui.barcode_installing") : tm("ui.barcode_unavailable"));
    } finally {
      setScanLoading(false);
    }
  };

  const getRecipes = async (wishOverride) => {
    if (inventory.length === 0) return;
    const effectiveWish = typeof wishOverride === "string" ? wishOverride : wish;
    setAiLoading(true);
    setRecipes("");
    setInlineCheck(null);
    setSaveMode(false);
    try {
      const task = recipesRequest({ inventory, cuisines: selectedCuisines, moments: selectedMoments, persons, wish: effectiveWish, singleRecipe, batchCooking, drinkPairing, strictStock, language: locale, today: localDate() });
      setRecipes(recipesResult(await runGemini(task)));
    } catch (e) {
      setRecipes(aiError(e));
    } finally {
      setAiLoading(false);
    }
  };

  // Cuisines cochées : gardées pour la prochaine fois (réglage preferred_cuisines).
  const toggleCuisine = (id) => {
    const next = selectedCuisines.includes(id) ? selectedCuisines.filter((c) => c !== id) : [...selectedCuisines, id];
    setSelectedCuisines(next);
    setSetting(db, "preferred_cuisines", next).catch(() => {});
  };
  const toggleMoment = (id) => setSelectedMoments((prev) => (prev.includes(id) ? prev.filter((m) => m !== id) : [...prev, id]));

  const handleSaveRecipe = async () => {
    try {
      const parts = splitRecipes(recipes);
      const content = savePart != null && parts[savePart] ? parts[savePart].content : recipes;
      const title = saveTitle.trim() || t("recipes.save_default_title", { date: new Date().toLocaleDateString(locale) });
      const row = await addSavedRecipe(db, { title, content });
      setSavedRecipes((prev) => [row, ...prev]);
      showToast(t("toasts.saved"));
      setSaveMode(false);
      setSaveTitle("");
      setSavePart(null);
    } catch {
      showToast(t("toasts.save_error"));
    }
  };

  // Présélectionne seulement ce qui peut être déduit sans risque (quantités comparables).
  const autoSelection = (matched) =>
    new Set((matched || []).filter((m) => computeConsumeAction(m, inventory.find((i) => i.id === m.inventoryId)).type !== "manual").map((m) => m.inventoryId));

  const runCheck = async (content) => {
    const task = checkRequest(content, inventory);
    const data = checkResult(await runGemini(task), task.inv);
    data.matched = aggregateMatched(data.matched);
    return data;
  };

  const handleCheckStock = async (recipe, content) => {
    const factor = recipe.servings ? (favServings[recipe.id] || recipe.servings) / recipe.servings : 1;
    setCheckLoading((prev) => ({ ...prev, [recipe.id]: true }));
    try {
      const data = await runCheck(scaleRecipeText(content || recipe.content, factor, locale));
      setCheckResults((prev) => ({ ...prev, [recipe.id]: data }));
      setConsumeSelection((prev) => ({ ...prev, [recipe.id]: autoSelection(data.matched) }));
    } catch (e) {
      showToast(aiError(e));
    } finally {
      setCheckLoading((prev) => ({ ...prev, [recipe.id]: false }));
    }
  };

  const handleInlineCheck = async (content) => {
    setInlineCheckLoading(true);
    try {
      const data = await runCheck(content);
      setInlineCheck(data);
      setInlineConsumeSelection(autoSelection(data.matched));
    } catch (e) {
      showToast(aiError(e));
    } finally {
      setInlineCheckLoading(false);
    }
  };

  // Déstockage d'une recette cuisinée : une transaction, annulable quelques secondes.
  const handleConsume = (recipeId, matched) => {
    const ids = matched.map((m) => m.inventoryId);
    if (pendingWrites.hasConflict(ids)) return false;
    const actions = aggregateMatched(matched)
      .map((m) => {
        const item = inventory.find((i) => i.id === m.inventoryId);
        return { item, action: computeConsumeAction(m, item) };
      })
      .filter(({ item }) => item);
    if (!actions.length) return;
    if (recipeId != null) setCheckResults((prev) => ({ ...prev, [recipeId]: null }));
    const r = actions.filter(({ action }) => action.type === "reduce").length;
    const d = actions.length - r;
    const message = r > 0 && d > 0 ? t("toasts.destock_reduced", { r, d }) : r > 0 ? t("toasts.destock_reduced_only", { count: r }) : t("toasts.destock_deleted_only", { count: d });
    setUndoMessage(t.has("toasts.pending_write") ? t("toasts.pending_write") : t("loading"));
    pendingWrites.schedule(async (isCurrent) => {
      try {
        const res = await consumeIngredients(db, actions);
        setInventory((prev) => res.updated.reduce(upsertById, prev.filter((i) => !res.removedIds.includes(i.id))));
        if (res.shopping.length) setShopping((prev) => res.shopping.reduce(upsertById, prev));
        if (isCurrent()) showToast(message);
        afterStockChange();
        return true;
      } catch (err) {
        await failed(err);
        return false;
      }
    }, ids);
    return true;
  };

  // ── Coach nutrition ──
  const refreshHealth = async () => {
    try {
      const ctx = await readHealthContext();
      setHealthContext(ctx);
    } catch {
      /* Health Connect indisponible */
    }
  };

  const authorizeHealth = async () => {
    try {
      const perms = await requestHealthPermissions();
      setHealthPerms(perms);
      if (perms.canReadWeight || perms.canReadSleep || perms.canReadActivity || perms.canReadNutrition) {
        await refreshHealth();
      }
      showToast(perms.canWriteNutrition ? tm("coach.hc_granted") : tm("coach.hc_partial"));
    } catch {
      showToast(tm("coach.hc_error"));
    }
  };

  const toggleCoachAutoSpeak = async (enabled) => {
    setCoachSettings((prev) => ({ ...prev, coach_auto_speak: enabled }));
    await setSetting(db, "coach_auto_speak", enabled).catch(() => {});
  };

  const handleDeleteMeal = async (id) => {
    try {
      await deleteMealLog(db, id);
      setRecentMeals((prev) => prev.filter((m) => m.id !== id));
    } catch (err) {
      await failed(err);
    }
  };

  const handleDismissMeal = (msgId) => {
    setCoachMessages((prev) => prev.map((m) => (m.id === msgId ? { ...m, dismissed: true } : m)));
  };

  const mergedMeals = useMemo(
    () => mergeHealthMeals(recentMeals, coachSettings.coach_health_enabled ? healthContext?.recentMeals : [], localDate()),
    [recentMeals, healthContext, coachSettings.coach_health_enabled],
  );

  const handleCoachSend = async ({ text, image }) => {
    if (coachLoading) return;
    const now = new Date();
    const nowTime = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
    const userMsg = { id: "u-" + Date.now(), role: "user", text: text || tm("coach.photo_sent"), hasImage: !!image };
    const history = coachMessages;
    setCoachMessages((prev) => [...prev, userMsg]);
    setCoachLoading(true);
    try {
      const task = coachRequest({
        messages: history,
        userText: text,
        image,
        inventory,
        todayMeals: mergedMeals.todayMeals,
        previousMeals: mergedMeals.previousMeals,
        healthContext: coachSettings.coach_health_enabled ? healthContext : null,
        customPrompt: coachSettings.coach_prompt,
        calorieGoal: coachSettings.coach_calorie_goal,
        proteinGoal: coachSettings.coach_protein_goal,
        language: locale,
        today: localDate(now),
        nowTime,
      });
      const raw = await runGemini(task);
      const { reply, meal } = parseCoachResult(raw, task.inv, now);
      setCoachMessages((prev) => [...prev, { id: "a-" + Date.now(), role: "assistant", text: reply, meal, validated: null, dismissed: false }]);
    } catch (e) {
      showToast(aiError(e));
      setCoachMessages((prev) => [...prev, { id: "e-" + Date.now(), role: "assistant", text: aiError(e), meal: null, validated: null, dismissed: false }]);
    } finally {
      setCoachLoading(false);
    }
  };

  const handleValidateMeal = async (msgId, draft, matchedToDeduct, { sendToHealth = true } = {}) => {
    const calories = Math.round(Number(draft.calories) || 0);
    if (calories <= 0) return;
    const numOrNull = (v) => (v === "" || v === null || v === undefined ? null : Number(v));
    const mealPayload = {
      name: String(draft.name || "").trim() || tm("coach.default_meal_name"),
      meal_type: draft.meal_type || "unknown",
      calories,
      protein: numOrNull(draft.protein),
      carbs: numOrNull(draft.carbs),
      fat: numOrNull(draft.fat),
      fiber: numOrNull(draft.fiber),
      sugar: numOrNull(draft.sugar),
      sodium: numOrNull(draft.sodium),
    };

    let healthConnectId = null;
    if (sendToHealth && coachSettings.coach_health_enabled && healthAvailable && healthPerms?.canWriteNutrition) {
      try {
        const res = await writeNutritionRecord({
          name: mealPayload.name,
          mealType: mealPayload.meal_type,
          calories: mealPayload.calories,
          protein: mealPayload.protein,
          carbs: mealPayload.carbs,
          fat: mealPayload.fat,
          fiber: mealPayload.fiber,
          sugar: mealPayload.sugar,
          sodium: mealPayload.sodium,
        });
        healthConnectId = res?.id || "synced";
      } catch {
        showToast(tm("coach.hc_write_fallback"));
      }
    }

    try {
      const saved = await addMealLog(db, { ...mealPayload, health_connect_id: healthConnectId });
      setRecentMeals((prev) => [...prev, saved]);

      let deductedCount = 0;
      if (matchedToDeduct.length > 0) {
        const actions = aggregateMatched(matchedToDeduct)
          .map((m) => {
            const item = inventory.find((i) => i.id === m.inventoryId);
            return { item, action: computeConsumeAction(m, item) };
          })
          .filter(({ item }) => item);
        if (actions.length > 0) {
          const res = await consumeIngredients(db, actions);
          setInventory((prev) => res.updated.reduce(upsertById, prev.filter((i) => !res.removedIds.includes(i.id))));
          if (res.shopping.length) setShopping((prev) => res.shopping.reduce(upsertById, prev));
          deductedCount = actions.length;
          afterStockChange();
        }
      }

      setCoachMessages((prev) =>
        prev.map((m) =>
          m.id === msgId
            ? {
                ...m,
                validated: {
                  name: saved.name,
                  calories: saved.calories,
                  protein: saved.protein,
                  healthSynced: !!healthConnectId,
                  deductedCount,
                },
              }
            : m,
        ),
      );
      showToast(healthConnectId ? tm("coach.validated_hc_toast") : tm("coach.validated_local_toast"));
    } catch (err) {
      await failed(err);
    }
  };

  // ── Bouton retour Android : feuilles et modes d'abord ──
  useBackHandler(addOpen, () => setAddOpen(false));
  useBackHandler(!!editItem, closeEdit);
  useBackHandler(!!scanItems, () => setScanItems(null));
  useBackHandler(ownRecipeOpen, () => setOwnRecipeOpen(false));
  useBackHandler(selectMode, () => { setSelectMode(false); setSelected(new Set()); setMovePicking(false); });
  useBackHandler(tab !== "inventory", () => setTab("inventory"));

  const openSettings = async () => {
    await pendingWrites.drain();
    navigate("/settings");
  };

  const allCategories = useMemo(() => {
    const base = Object.fromEntries(Object.entries(CATEGORIES).map(([k, v]) => [k, { ...v, label: tcat(k) }]));
    return { ...base, ...Object.fromEntries(customLocations.map((l) => [l.id, { label: l.label, icon: l.icon || "📦", color: l.color }])) };
  }, [customLocations, tcat]);
  const unknownCategory = useMemo(() => ({ label: tcat("other"), icon: "📦", color: "#94a3b8" }), [tcat]);

  const expiringSoon = inventory.filter((i) => {
    const d = daysUntil(i.expiry);
    return d !== null && d <= 3;
  });
  const filtered = filter === "all" ? inventory : inventory.filter((i) => i.location === filter);
  const searched = search.trim() ? filtered.filter((i) => i.name.toLowerCase().includes(search.trim().toLowerCase())) : filtered;
  const sorted = [...searched].sort((a, b) => (daysUntil(a.expiry) ?? 9999) - (daysUntil(b.expiry) ?? 9999));
  const openShopping = shopping.filter((s) => !s.checked).length;

  if (!loaded) return <div style={{ minHeight: "100vh", display: "grid", placeItems: "center", background: "#faf9f6", color: "#94a3b8", fontFamily: "system-ui", fontSize: 14 }}>{tm("loading")}</div>;

  const tabs = [
    ["inventory", t("tab_inventory")],
    ["coach", tm("coach.tab")],
    ["recipes", t("tab_recipes")],
    ["favorites", t("tab_favorites")],
    ["shopping", t("tab_shopping")],
  ];

  return (
    <div style={{ minHeight: "100vh", background: "var(--bg)", color: "var(--text)", fontFamily: "'Inter', system-ui, sans-serif", paddingBottom: aboveNav(96) }}>
      {toast && <Toast msg={toast} onDone={() => setToast("")} bottom={aboveNav(88)} />}
      {undoAction && <Toast msg={undoMessage} onUndo={undoAction} duration={null} bottom={aboveNav(140)} />}

      <div style={{ background: "var(--header)", padding: "calc(14px + env(safe-area-inset-top, 0px)) 18px 14px", color: "var(--header-text)" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ fontSize: 22, fontWeight: 800, letterSpacing: -0.5 }}>{t("header_title")}</div>
          <button
            onClick={openSettings}
            aria-label={tm("settings_btn")}
            data-testid="open-settings"
            style={{ background: "rgba(255,255,255,0.1)", color: "var(--header-text)", border: "1px solid rgba(255,255,255,0.15)", borderRadius: 10, padding: "8px 10px", fontSize: 16, cursor: "pointer", lineHeight: 1 }}
          >
            ⚙️
          </button>
        </div>
        <div style={{ fontSize: 13, color: "var(--header-muted)", marginTop: 2 }}>
          <span data-testid="item-count">{t("ingredients_count", { count: inventory.length })}</span>
          {expiringSoon.length > 0 && <span style={{ marginLeft: 10, color: "#fb923c", fontWeight: 700 }}>{t("expiring_soon", { count: expiringSoon.length })}</span>}
        </div>
      </div>

      {!selectMode && <BottomNav tabs={tabs} tab={tab} setTab={setTab} badges={{ shopping: openShopping }} />}

      <div style={{ padding: "14px 14px 0", maxWidth: 560, margin: "0 auto" }}>
        {tab === "inventory" && (
          <InventoryView
            loaded={loaded}
            inventory={inventory}
            sorted={sorted}
            allCategories={allCategories}
            unknownCategory={unknownCategory}
            search={search}
            setSearch={setSearch}
            filter={filter}
            setFilter={setFilter}
            monthStats={monthStats}
            bilanCurrency={bilanCurrency}
            changeBilanCurrency={changeBilanCurrency}
            locale={locale}
            selectMode={selectMode}
            setSelectMode={setSelectMode}
            selected={selected}
            setSelected={setSelected}
            toggleSelect={toggleSelect}
            movePicking={movePicking}
            setMovePicking={setMovePicking}
            removeSelected={removeSelected}
            moveSelected={moveSelected}
            startEdit={startEdit}
            removeItem={removeItem}
            onAdd={() => setAddOpen(true)}
            addExampleItems={addExampleItems}
            pushState={pushState}
            enablePush={enablePush}
            dismissPush={() => { try { localStorage.setItem(PUSH_DISMISSED, "1"); } catch {} setPushState("hidden"); }}
          />
        )}

        {tab === "coach" && (hasKey ? (
          <CoachView
            locale={locale}
            inventory={inventory}
            todayMeals={mergedMeals.todayMeals}
            onDeleteMeal={handleDeleteMeal}
            healthContext={healthContext}
            healthAvailable={healthAvailable}
            healthPerms={healthPerms}
            healthEnabled={coachSettings.coach_health_enabled}
            onAuthorizeHealth={authorizeHealth}
            onRefreshHealth={refreshHealth}
            calorieGoal={coachSettings.coach_calorie_goal}
            proteinGoal={coachSettings.coach_protein_goal}
            autoSpeak={coachSettings.coach_auto_speak}
            onToggleAutoSpeak={toggleCoachAutoSpeak}
            messages={coachMessages}
            loading={coachLoading}
            onSend={handleCoachSend}
            onClearChat={() => setCoachMessages([])}
            onValidateMeal={handleValidateMeal}
            onDismissMeal={handleDismissMeal}
            onOpenSettings={openSettings}
          />
        ) : (
          <div data-testid="ai-no-key" style={{ ...card, padding: 16, fontSize: 14, lineHeight: 1.6 }}>
            <div style={{ fontWeight: 800, fontSize: 16, marginBottom: 6 }}>{tm("coach.no_key_title")}</div>
            <div style={{ marginBottom: 12, color: "var(--muted)" }}>{tm("coach.no_key_hint")}</div>
            <button onClick={openSettings} style={btnPrimary}>{tm("ai.no_key_btn")}</button>
          </div>
        ))}

        {tab === "recipes" && (hasKey ? (
          <RecipesView
            inventory={inventory}
            persons={persons}
            setPersons={setPersons}
            selectedMoments={selectedMoments}
            toggleMoment={toggleMoment}
            selectedCuisines={selectedCuisines}
            toggleCuisine={toggleCuisine}
            wish={wish}
            setWish={setWish}
            singleRecipe={singleRecipe}
            setSingleRecipe={setSingleRecipe}
            batchCooking={batchCooking}
            setBatchCooking={setBatchCooking}
            drinkPairing={drinkPairing}
            setDrinkPairing={setDrinkPairing}
            strictStock={strictStock}
            setStrictStock={setStrictStock}
            getRecipes={getRecipes}
            aiLoading={aiLoading}
            recipes={recipes}
            showToast={showToast}
            locale={locale}
            saveMode={saveMode}
            setSaveMode={setSaveMode}
            saveTitle={saveTitle}
            setSaveTitle={setSaveTitle}
            savePart={savePart}
            setSavePart={setSavePart}
            handleSaveRecipe={handleSaveRecipe}
            inlineCheck={inlineCheck}
            setInlineCheck={setInlineCheck}
            inlineCheckLoading={inlineCheckLoading}
            handleInlineCheck={handleInlineCheck}
            inlineConsumeSelection={inlineConsumeSelection}
            setInlineConsumeSelection={setInlineConsumeSelection}
            addToShopping={addToShopping}
            handleConsume={handleConsume}
          />
        ) : (
          <div data-testid="ai-no-key" style={{ ...card, padding: 16, fontSize: 14, lineHeight: 1.6 }}>
            <div style={{ fontWeight: 800, fontSize: 16, marginBottom: 6 }}>{tm("ai.no_key_title")}</div>
            <div style={{ marginBottom: 12, color: "var(--muted)" }}>{tm("ai.no_key_hint")}</div>
            <button onClick={openSettings} style={btnPrimary}>{tm("ai.no_key_btn")}</button>
          </div>
        ))}

        {tab === "shopping" && (
          <ShoppingView
            sname={sname}
            setSname={setSname}
            sqty={sqty}
            setSqty={setSqty}
            onAdd={handleShoppingAdd}
            shopping={shopping}
            onToggle={toggleShoppingItem}
            onRemove={removeShoppingItem}
            onTransfer={transferChecked}
          />
        )}

        {tab === "favorites" && (
          <FavoritesView
            savedRecipes={savedRecipes}
            locale={locale}
            expandedFav={expandedFav}
            setExpandedFav={setExpandedFav}
            onDelete={handleDeleteFav}
            onOpenOwn={() => setOwnRecipeOpen(true)}
            hasKey={hasKey}
            favServings={favServings}
            changeFavServings={changeFavServings}
            checkResults={checkResults}
            setCheckResults={setCheckResults}
            checkLoading={checkLoading}
            onCheckStock={handleCheckStock}
            consumeSelection={consumeSelection}
            setConsumeSelection={setConsumeSelection}
            inventory={inventory}
            addToShopping={addToShopping}
            handleConsume={handleConsume}
          />
        )}
      </div>

      {addOpen && (
        <AddSheet
          onClose={() => setAddOpen(false)}
          hasKey={hasKey}
          locale={locale}
          allCategories={allCategories}
          suggestions={names}
          dictText={dictText}
          setDictText={setDictText}
          onAnalyze={handleDictation}
          aiLoading={aiLoading}
          onBarcode={onBarcode}
          onScanFile={onScanFile}
          onManualAdd={manualAdd}
          recallMemory={recallMemory}
          scanLoading={scanLoading}
        />
      )}

      {ownRecipeOpen && (
        <OwnRecipeSheet
          title={ownTitle}
          setTitle={setOwnTitle}
          content={ownContent}
          setContent={setOwnContent}
          servings={ownServings}
          setServings={setOwnServings}
          saving={ownSaving}
          onSave={handleOwnRecipeSave}
          onClose={() => setOwnRecipeOpen(false)}
        />
      )}

      {scanItems && (
        <ReviewSheet items={scanItems} setItems={setScanItems} update={updateScanItem} allCategories={allCategories} onAdd={addScannedItems} saving={scanSaving} note={reviewNote} />
      )}

      {editItem && editDraft && (
        <EditSheet item={editItem} draft={editDraft} setDraft={setEditDraft} onSave={saveEdit} onCancel={closeEdit} saving={formSaving} allCategories={allCategories} suggestions={names} />
      )}
    </div>
  );
}
