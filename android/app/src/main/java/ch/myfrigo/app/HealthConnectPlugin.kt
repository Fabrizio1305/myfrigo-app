package ch.myfrigo.app

import android.content.Intent
import androidx.activity.result.ActivityResultLauncher
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.PermissionController
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.ActiveCaloriesBurnedRecord
import androidx.health.connect.client.records.MealType
import androidx.health.connect.client.records.NutritionRecord
import androidx.health.connect.client.records.SleepSessionRecord
import androidx.health.connect.client.records.StepsRecord
import androidx.health.connect.client.records.TotalCaloriesBurnedRecord
import androidx.health.connect.client.records.WeightRecord
import androidx.health.connect.client.records.metadata.Metadata
import androidx.health.connect.client.request.AggregateRequest
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
import androidx.health.connect.client.units.Energy
import androidx.health.connect.client.units.Mass
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import kotlin.math.roundToInt

@CapacitorPlugin(name = "HealthConnect")
class HealthConnectPlugin : Plugin() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private var permissionLauncher: ActivityResultLauncher<Set<String>>? = null
    private var pendingPermCall: PluginCall? = null

    private val permWriteNutrition = HealthPermission.getWritePermission(NutritionRecord::class)
    private val permReadNutrition = HealthPermission.getReadPermission(NutritionRecord::class)
    private val permReadWeight = HealthPermission.getReadPermission(WeightRecord::class)
    private val permReadSleep = HealthPermission.getReadPermission(SleepSessionRecord::class)
    private val permReadTotalCal = HealthPermission.getReadPermission(TotalCaloriesBurnedRecord::class)
    private val permReadActiveCal = HealthPermission.getReadPermission(ActiveCaloriesBurnedRecord::class)
    private val permReadSteps = HealthPermission.getReadPermission(StepsRecord::class)

    private val allPermissions = setOf(
        permWriteNutrition,
        permReadNutrition,
        permReadWeight,
        permReadSleep,
        permReadTotalCal,
        permReadActiveCal,
        permReadSteps,
    )

    override fun load() {
        permissionLauncher = bridge.registerForActivityResult(
            PermissionController.createRequestPermissionResultContract()
        ) { granted ->
            val call = pendingPermCall
            pendingPermCall = null
            if (call != null) {
                call.resolve(buildPermStatus(granted))
            }
        }
    }

    override fun handleOnDestroy() {
        scope.cancel()
        super.handleOnDestroy()
    }

    private fun sdkStatus(): Int = HealthConnectClient.getSdkStatus(context)

    private fun clientOrNull(): HealthConnectClient? {
        return if (sdkStatus() == HealthConnectClient.SDK_AVAILABLE) {
            HealthConnectClient.getOrCreate(context)
        } else null
    }

    private fun buildPermStatus(granted: Set<String>): JSObject {
        val out = JSObject()
        val arr = JSArray()
        granted.forEach { arr.put(it) }
        out.put("granted", arr)
        out.put("canWriteNutrition", granted.contains(permWriteNutrition))
        out.put("canReadNutrition", granted.contains(permReadNutrition))
        out.put("canReadWeight", granted.contains(permReadWeight))
        out.put("canReadSleep", granted.contains(permReadSleep))
        out.put(
            "canReadActivity",
            granted.contains(permReadSteps) || granted.contains(permReadActiveCal) || granted.contains(permReadTotalCal)
        )
        out.put("allGranted", granted.containsAll(allPermissions))
        return out
    }

    @PluginMethod
    fun isAvailable(call: PluginCall) {
        val code = sdkStatus()
        val status = when (code) {
            HealthConnectClient.SDK_AVAILABLE -> "available"
            HealthConnectClient.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED -> "provider_update_required"
            else -> "unavailable"
        }
        val out = JSObject()
        out.put("available", code == HealthConnectClient.SDK_AVAILABLE)
        out.put("status", status)
        call.resolve(out)
    }

    @PluginMethod
    override fun checkPermissions(call: PluginCall) {
        val client = clientOrNull()
        if (client == null) {
            call.resolve(buildPermStatus(emptySet()))
            return
        }
        scope.launch {
            try {
                val granted = client.permissionController.getGrantedPermissions()
                call.resolve(buildPermStatus(granted))
            } catch (e: Exception) {
                call.reject("check_permissions_failed", e)
            }
        }
    }

    @PluginMethod
    override fun requestPermissions(call: PluginCall) {
        if (sdkStatus() != HealthConnectClient.SDK_AVAILABLE) {
            call.reject("health_connect_unavailable")
            return
        }
        val launcher = permissionLauncher
        if (launcher == null) {
            call.reject("launcher_not_ready")
            return
        }
        pendingPermCall = call
        activity.runOnUiThread {
            try {
                launcher.launch(allPermissions)
            } catch (e: Exception) {
                pendingPermCall = null
                call.reject("request_permissions_failed", e)
            }
        }
    }

    @PluginMethod
    fun openSettings(call: PluginCall) {
        try {
            val intent = Intent(HealthConnectClient.ACTION_HEALTH_CONNECT_SETTINGS)
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            context.startActivity(intent)
            call.resolve()
        } catch (e: Exception) {
            call.reject("open_settings_failed", e)
        }
    }

    @PluginMethod
    fun writeNutrition(call: PluginCall) {
        val client = clientOrNull()
        if (client == null) {
            call.reject("health_connect_unavailable")
            return
        }
        val calories = call.getDouble("calories")
        if (calories == null || calories <= 0.0) {
            call.reject("invalid_calories")
            return
        }
        val name = call.getString("name")?.trim()?.take(200)
        val mealTypeStr = call.getString("mealType") ?: "unknown"
        val mealType = when (mealTypeStr) {
            "breakfast" -> MealType.MEAL_TYPE_BREAKFAST
            "lunch" -> MealType.MEAL_TYPE_LUNCH
            "dinner" -> MealType.MEAL_TYPE_DINNER
            "snack" -> MealType.MEAL_TYPE_SNACK
            else -> MealType.MEAL_TYPE_UNKNOWN
        }
        val now = Instant.now()
        val endTime = call.getString("endTime")?.let { runCatching { Instant.parse(it) }.getOrNull() } ?: now
        val startTime = call.getString("startTime")?.let { runCatching { Instant.parse(it) }.getOrNull() }
            ?: endTime.minus(Duration.ofMinutes(15))
        val zoneOffset = ZoneId.systemDefault().rules.getOffset(endTime)

        val protein = call.getDouble("protein")?.takeIf { it >= 0.0 }?.let { Mass.grams(it) }
        val carbs = call.getDouble("carbs")?.takeIf { it >= 0.0 }?.let { Mass.grams(it) }
        val fat = call.getDouble("fat")?.takeIf { it >= 0.0 }?.let { Mass.grams(it) }
        val fiber = call.getDouble("fiber")?.takeIf { it >= 0.0 }?.let { Mass.grams(it) }
        val sugar = call.getDouble("sugar")?.takeIf { it >= 0.0 }?.let { Mass.grams(it) }
        val sodium = call.getDouble("sodium")?.takeIf { it >= 0.0 }?.let { Mass.milligrams(it) }

        scope.launch {
            try {
                val granted = client.permissionController.getGrantedPermissions()
                if (!granted.contains(permWriteNutrition)) {
                    call.reject("permission_denied")
                    return@launch
                }
                val record = NutritionRecord(
                    startTime = startTime,
                    startZoneOffset = zoneOffset,
                    endTime = endTime,
                    endZoneOffset = zoneOffset,
                    energy = Energy.kilocalories(calories),
                    protein = protein,
                    totalCarbohydrate = carbs,
                    totalFat = fat,
                    dietaryFiber = fiber,
                    sugar = sugar,
                    sodium = sodium,
                    mealType = mealType,
                    name = name,
                    metadata = Metadata.manualEntry(),
                )
                val response = client.insertRecords(listOf(record))
                val out = JSObject()
                out.put("id", response.recordIdsList.firstOrNull() ?: "")
                call.resolve(out)
            } catch (e: Exception) {
                call.reject("write_nutrition_failed", e)
            }
        }
    }

    @PluginMethod
    fun readContext(call: PluginCall) {
        val client = clientOrNull()
        if (client == null) {
            val out = JSObject()
            out.put("available", false)
            call.resolve(out)
            return
        }
        scope.launch {
            try {
                val granted = client.permissionController.getGrantedPermissions()
                val now = Instant.now()
                val zone = ZoneId.systemDefault()
                val startOfToday = LocalDate.now(zone).atStartOfDay(zone).toInstant()
                val out = JSObject()
                out.put("available", true)
                out.put("fetchedAt", now.toString())

                // 1. Poids (30 derniers jours)
                if (granted.contains(permReadWeight)) {
                    runCatching {
                        val resp = client.readRecords(
                            ReadRecordsRequest(
                                WeightRecord::class,
                                timeRangeFilter = TimeRangeFilter.between(now.minus(Duration.ofDays(30)), now),
                            )
                        )
                        val sorted = resp.records.sortedBy { it.time }
                        if (sorted.isNotEmpty()) {
                            val latest = sorted.last()
                            val first = sorted.first()
                            val w = JSObject()
                            val latestKg = (latest.weight.inKilograms * 10.0).roundToInt() / 10.0
                            w.put("latestKg", latestKg)
                            w.put("latestDate", latest.time.atZone(zone).toLocalDate().toString())
                            w.put("count30d", sorted.size)
                            if (sorted.size >= 2) {
                                val delta = ((latest.weight.inKilograms - first.weight.inKilograms) * 10.0).roundToInt() / 10.0
                                w.put("delta30dKg", delta)
                            }
                            out.put("weight", w)
                        }
                    }
                }

                // 2. Sommeil (7 derniers jours)
                if (granted.contains(permReadSleep)) {
                    runCatching {
                        val resp = client.readRecords(
                            ReadRecordsRequest(
                                SleepSessionRecord::class,
                                timeRangeFilter = TimeRangeFilter.between(now.minus(Duration.ofDays(7)), now),
                            )
                        )
                        val sessions = resp.records
                            .map { it to Duration.between(it.startTime, it.endTime).toMinutes() }
                            .filter { it.second >= 60 }
                            .sortedBy { it.first.endTime }
                        if (sessions.isNotEmpty()) {
                            val last = sessions.last()
                            val avg = sessions.map { it.second }.average().roundToInt()
                            val s = JSObject()
                            s.put("lastNightMinutes", last.second)
                            s.put("lastNightDate", last.first.endTime.atZone(zone).toLocalDate().toString())
                            s.put("avg7dMinutes", avg)
                            s.put("nightsCount", sessions.size)
                            out.put("sleep", s)
                        }
                    }
                }

                // 3. Activité du jour (pas, calories actives, calories totales)
                val metrics = mutableSetOf<androidx.health.connect.client.aggregate.AggregateMetric<*>>()
                if (granted.contains(permReadSteps)) metrics.add(StepsRecord.COUNT_TOTAL)
                if (granted.contains(permReadActiveCal)) metrics.add(ActiveCaloriesBurnedRecord.ACTIVE_CALORIES_TOTAL)
                if (granted.contains(permReadTotalCal)) metrics.add(TotalCaloriesBurnedRecord.ENERGY_TOTAL)
                if (metrics.isNotEmpty()) {
                    runCatching {
                        val agg = client.aggregate(
                            AggregateRequest(
                                metrics = metrics,
                                timeRangeFilter = TimeRangeFilter.between(startOfToday, now),
                            )
                        )
                        val act = JSObject()
                        agg[StepsRecord.COUNT_TOTAL]?.let { act.put("steps", it) }
                        agg[ActiveCaloriesBurnedRecord.ACTIVE_CALORIES_TOTAL]?.let { act.put("activeCalories", it.inKilocalories.roundToInt()) }
                        agg[TotalCaloriesBurnedRecord.ENERGY_TOTAL]?.let { act.put("totalCalories", it.inKilocalories.roundToInt()) }
                        if (act.length() > 0) out.put("activity", act)
                    }
                }

                // 4. Repas des 3 derniers jours (pour mémoire du jour + variété alimentaire)
                if (granted.contains(permReadNutrition)) {
                    runCatching {
                        val resp = client.readRecords(
                            ReadRecordsRequest(
                                NutritionRecord::class,
                                timeRangeFilter = TimeRangeFilter.between(now.minus(Duration.ofDays(3)), now),
                            )
                        )
                        val mealsArr = JSArray()
                        resp.records.sortedBy { it.startTime }.forEach { r ->
                            val m = JSObject()
                            m.put("id", r.metadata.id)
                            m.put("logged_date", r.startTime.atZone(zone).toLocalDate().toString())
                            m.put(
                                "meal_type",
                                when (r.mealType) {
                                    MealType.MEAL_TYPE_BREAKFAST -> "breakfast"
                                    MealType.MEAL_TYPE_LUNCH -> "lunch"
                                    MealType.MEAL_TYPE_DINNER -> "dinner"
                                    MealType.MEAL_TYPE_SNACK -> "snack"
                                    else -> "unknown"
                                }
                            )
                            m.put("name", r.name?.takeIf { it.isNotBlank() } ?: "Repas")
                            r.energy?.let { m.put("calories", it.inKilocalories.roundToInt()) }
                            r.protein?.let { m.put("protein", (it.inGrams * 10.0).roundToInt() / 10.0) }
                            r.totalCarbohydrate?.let { m.put("carbs", (it.inGrams * 10.0).roundToInt() / 10.0) }
                            r.totalFat?.let { m.put("fat", (it.inGrams * 10.0).roundToInt() / 10.0) }
                            mealsArr.put(m)
                        }
                        if (mealsArr.length() > 0) out.put("recentMeals", mealsArr)
                    }
                }

                call.resolve(out)
            } catch (e: Exception) {
                call.reject("read_context_failed", e)
            }
        }
    }
}
