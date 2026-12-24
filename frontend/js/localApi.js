(function () {
    const PROFILE_KEY = 'user.profile';
    const RAIL_KEY = 'assistant.rail';

    function nowIso() { return new Date().toISOString(); }

    function pad(n) { return String(n).padStart(2, '0'); }

    function today() {
        const d = new Date();
        return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
    }

    function addDays(dateStr, delta) {
        const d = new Date(dateStr + 'T00:00:00');
        d.setDate(d.getDate() + delta);
        return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
    }

    function ok(data) { return { code: 200, data: data, message: 'ok' }; }
    function fail(message) { return { code: 500, message: message }; }

    const DEFAULT_PROFILE = {
        displayName: '我',
        gender: '',
        age: null,
        heightCm: null,
        weightKg: null,
        activityLevel: '',
        healthGoal: '',
        tastePreferencesJson: '[]',
        region: '',
        dailyCalorieGoal: null,
        proteinGoal: null,
        carbsGoal: null,
        fatGoal: null,
        foodPreferencesJson: '[]',
        foodAllergiesJson: '[]',
        healthConditionsJson: '[]'
    };

    async function init() {
        window.DB.ensureDefaultAccount();
        if (!(await window.DB.getSetting('ai.endpoint', null))) {
            await window.DB.setSetting('ai.endpoint', 'https://api.deepseek.com/v1');
        }
        if (!(await window.DB.getSetting('ai.model', null))) {
            await window.DB.setSetting('ai.model', 'deepseek-chat');
        }
        if (!(await window.DB.getSetting(PROFILE_KEY, null))) {
            const acc = window.DB.currentAccount();
            const displayName = (acc && acc.displayName) || DEFAULT_PROFILE.displayName;
            await window.DB.setSetting(PROFILE_KEY, Object.assign({}, DEFAULT_PROFILE, { displayName: displayName, updatedAt: nowIso() }));
        }
    }

    function byDateDesc(a, b) {
        if (a.recordDate > b.recordDate) return -1;
        if (a.recordDate < b.recordDate) return 1;
        return 0;
    }

    function byDateAsc(a, b) { return byDateDesc(b, a); }

    function parseJsonArr(v) {
        if (v == null || String(v).trim() === '') return [];
        if (Array.isArray(v)) return v;
        try {
            const arr = JSON.parse(v);
            return Array.isArray(arr) ? arr : [];
        } catch (e) { return []; }
    }

    function toJsonArr(v) {
        if (v == null) return '[]';
        if (Array.isArray(v)) { try { return JSON.stringify(v); } catch (e) { return '[]'; } }
        if (typeof v === 'string') {
            const t = v.trim();
            if (t === '') return '[]';
            if (t.startsWith('[')) return v;
            return JSON.stringify([t]);
        }
        return '[]';
    }

    // 存储字段 -> DTO 数组字段的映射
    const ARR_FIELDS = ['tastePreferences', 'foodPreferences', 'foodAllergies', 'healthConditions'];

    function profileToDto(stored) {
        if (!stored) return stored;
        const dto = Object.assign({}, stored);
        ARR_FIELDS.forEach(function (name) {
            const jsonKey = name + 'Json';
            if (Object.prototype.hasOwnProperty.call(stored, jsonKey)) {
                dto[name] = parseJsonArr(stored[jsonKey]);
            } else if (stored[name] != null) {
                dto[name] = Array.isArray(stored[name]) ? stored[name] : parseJsonArr(stored[name]);
            }
        });
        return dto;
    }

    function normalizeProfilePatch(patch) {
        if (!patch) return {};
        const next = {};
        Object.keys(patch).forEach(function (k) {
            if (ARR_FIELDS.indexOf(k) >= 0) {
                next[k + 'Json'] = toJsonArr(patch[k]);
            } else {
                next[k] = patch[k];
            }
        });
        return next;
    }

    async function getProfile() {
        return profileToDto(await window.DB.getSetting(PROFILE_KEY, null));
    }

    async function saveProfile(patch) {
        const curRaw = (await window.DB.getSetting(PROFILE_KEY, null)) || {};
        const cur = profileToDto(curRaw);
        const next = Object.assign({}, cur, normalizeProfilePatch(patch), { updatedAt: nowIso() });
        await window.DB.setSetting(PROFILE_KEY, next);
        return next;
    }

    async function getRail() {
        return window.DB.getSetting(RAIL_KEY, '');
    }

    async function saveRail(data) {
        await window.DB.setSetting(RAIL_KEY, data);
        return data;
    }

    async function weightStats() {
        const rows = await window.DB.all('weightRecords');
        if (rows.length === 0) {
            return ok({ totalRecords: 0, firstWeight: null, firstDate: null, currentWeight: null, currentDate: null, changeKg: null, changePercent: null, avgWeight: null, minWeight: null, maxWeight: null });
        }
        rows.sort(byDateDesc);
        const latest = rows[0];
        const earliest = rows[rows.length - 1];
        let sum = 0, min = Infinity, max = -Infinity;
        rows.forEach(function (r) {
            sum += r.weightKg;
            if (r.weightKg < min) min = r.weightKg;
            if (r.weightKg > max) max = r.weightKg;
        });
        const avg = sum / rows.length;
        const change = latest.weightKg - earliest.weightKg;
        const changePct = earliest.weightKg !== 0 ? (change / earliest.weightKg) * 100 : 0;
        return ok({
            totalRecords: rows.length,
            firstWeight: earliest.weightKg,
            firstDate: earliest.recordDate,
            currentWeight: latest.weightKg,
            currentDate: latest.recordDate,
            changeKg: Math.round(change * 10) / 10,
            changePercent: Math.round(changePct * 100) / 100,
            avgWeight: Math.round(avg * 10) / 10,
            minWeight: min,
            maxWeight: max
        });
    }

    async function weightChart(days) {
        const since = addDays(today(), -(days || 180));
        const rows = await window.DB.all('weightRecords');
        const filtered = rows.filter(function (r) { return r.recordDate > since; });
        filtered.sort(byDateAsc);
        return ok(filtered.map(function (r) { return { recordDate: r.recordDate, weightKg: r.weightKg }; }));
    }

    async function weightPage(page, size) {
        const rows = await window.DB.all('weightRecords');
        rows.sort(byDateDesc);
        const start = (page || 0) * (size || 10);
        return ok({ content: rows.slice(start, start + (size || 10)), totalElements: rows.length });
    }

    async function addWeight(rec) {
        const date = rec.recordDate || today();
        const existing = (await window.DB.allByIndex('weightRecords', 'recordDate', date))[0];
        if (existing) {
            const updated = Object.assign({}, existing, { weightKg: rec.weightKg, note: rec.note });
            await window.DB.put('weightRecords', updated);
            return ok(updated);
        }
        const row = Object.assign({}, rec, { recordDate: date, createdAt: nowIso() });
        const id = await window.DB.put('weightRecords', row);
        row.id = id;
        return ok(row);
    }

    async function deleteWeight(id) {
        await window.DB.del('weightRecords', id);
        return ok(null);
    }

    function normalizeMealType(raw) {
        if (raw == null || String(raw).trim() === '') return '午餐';
        const s = String(raw).trim().toLowerCase();
        if (s.indexOf('早') >= 0 || s.indexOf('breakfast') >= 0) return '早餐';
        if (s.indexOf('午') >= 0 || s.indexOf('lunch') >= 0) return '午餐';
        if (s.indexOf('晚') >= 0 || s.indexOf('dinner') >= 0) return '晚餐';
        if (s.indexOf('加餐') >= 0 || s.indexOf('snack') >= 0 || s.indexOf('夜宵') >= 0 || s.indexOf('宵夜') >= 0) return '加餐';
        return '午餐';
    }

    function calcPercent(actual, goal) {
        if (actual == null || goal == null || goal === 0) return null;
        return Math.round((actual / goal) * 1000) / 10;
    }

    function buildDailyDto(dateStr, items, profile) {
        let totalCal = 0, totalPro = 0, totalCar = 0, totalFat = 0;
        items.forEach(function (fd) {
            if (fd.calories != null) totalCal += fd.calories;
            if (fd.protein != null) totalPro += fd.protein;
            if (fd.carbs != null) totalCar += fd.carbs;
            if (fd.fat != null) totalFat += fd.fat;
        });
        const avgCal = items.length ? totalCal / items.length : 0;
        const dto = {
            date: dateStr,
            totalItems: items.length,
            totalCalories: Math.round(totalCal * 10) / 10,
            totalProtein: Math.round(totalPro * 10) / 10,
            totalCarbs: Math.round(totalCar * 10) / 10,
            totalFat: Math.round(totalFat * 10) / 10,
            avgCaloriesPerMeal: Math.round(avgCal * 10) / 10,
            items: items
        };
        if (profile) {
            dto.calorieGoal = profile.dailyCalorieGoal || null;
            dto.proteinGoal = profile.proteinGoal || null;
            dto.carbsGoal = profile.carbsGoal || null;
            dto.fatGoal = profile.fatGoal || null;
            dto.caloriePercent = calcPercent(dto.totalCalories, profile.dailyCalorieGoal);
            dto.proteinPercent = calcPercent(dto.totalProtein, profile.proteinGoal);
            dto.carbsPercent = calcPercent(dto.totalCarbs, profile.carbsGoal);
            dto.fatPercent = calcPercent(dto.totalFat, profile.fatGoal);
        }
        return dto;
    }

    async function weeklySummary(endDate) {
        const end = endDate || today();
        const start = addDays(end, -6);
        const all = await window.DB.all('foodDiaries');
        const profile = await getProfile();
        const result = [];
        for (let i = 0; i < 7; i++) {
            const d = addDays(start, i);
            const items = all.filter(function (fd) { return fd.recordDate === d; });
            result.push(buildDailyDto(d, items, profile));
        }
        return result;
    }

    function sumWeek(week) {
        let days = 0, cal = 0, pro = 0, car = 0, fat = 0;
        week.forEach(function (d) {
            if (d.totalItems > 0) {
                days++;
                cal += d.totalCalories || 0;
                pro += d.totalProtein || 0;
                car += d.totalCarbs || 0;
                fat += d.totalFat || 0;
            }
        });
        return { days: days, cal: cal, pro: pro, car: car, fat: fat };
    }

    /* ===== 饮水记录 ===== */
    async function waterStats() {
        const rows = await window.DB.all('waterIntakes');
        const target = 2000;
        const todayStr = today();
        const weekStart = addDays(todayStr, -6);
        let todayAmount = 0, weekTotal = 0, weekDays = 0;
        rows.forEach(function (w) {
            if (w.recordDate === todayStr) todayAmount += (w.amountMl || 0);
            if (w.recordDate && w.recordDate >= weekStart) {
                weekTotal += (w.amountMl || 0);
                weekDays++;
            }
        });
        const todayPercent = Math.round((todayAmount / target) * 1000) / 10;
        const weekAvg = Math.round((weekTotal / 7.0) * 10) / 10;
        return ok({
            todayAmountMl: Math.round(todayAmount * 10) / 10,
            targetMl: target,
            todayPercent: todayPercent,
            weekTotalMl: Math.round(weekTotal * 10) / 10,
            weekAvgMl: weekAvg,
            weekDays: weekDays,
            totalRecords: rows.length
        });
    }

    async function waterChart(days) {
        const since = addDays(today(), -(days || 30));
        const rows = await window.DB.all('waterIntakes');
        return ok(rows.filter(function (r) { return r.recordDate > since; })
            .sort(byDateAsc)
            .map(function (r) { return { recordDate: r.recordDate, amountMl: r.amountMl }; }));
    }

    async function waterPage(page, size) {
        const rows = await window.DB.all('waterIntakes');
        rows.sort(byDateDesc);
        const start = (page || 0) * (size || 10);
        return ok({ content: rows.slice(start, start + (size || 10)), totalElements: rows.length });
    }

    async function addWater(rec) {
        const date = rec.recordDate || today();
        const amount = Number(rec.amountMl) || 0;
        const existing = (await window.DB.allByIndex('waterIntakes', 'recordDate', date))[0];
        if (existing) {
            const updated = Object.assign({}, existing, {
                amountMl: Math.round((existing.amountMl + amount) * 10) / 10,
                note: (rec.note != null && String(rec.note).trim() !== '') ? rec.note : existing.note
            });
            await window.DB.put('waterIntakes', updated);
            return ok(updated);
        }
        const row = Object.assign({}, rec, { amountMl: amount, recordDate: date, createdAt: nowIso() });
        const id = await window.DB.put('waterIntakes', row);
        row.id = id;
        return ok(row);
    }

    async function deleteWater(id) {
        await window.DB.del('waterIntakes', id);
        return ok(null);
    }

    /* ===== 食物日记 ===== */
    async function diaryDaily(date) {
        const d = date || today();
        const items = await window.DB.allByIndex('foodDiaries', 'recordDate', d);
        const profile = await getProfile();
        return ok(buildDailyDto(d, items, profile));
    }

    async function diaryPage(date, page, size) {
        let rows;
        if (date) rows = await window.DB.allByIndex('foodDiaries', 'recordDate', date);
        else rows = await window.DB.all('foodDiaries');
        rows.sort(function (a, b) {
            if (a.recordDate !== b.recordDate) return a.recordDate > b.recordDate ? -1 : 1;
            return (b.createdAt || '') > (a.createdAt || '') ? 1 : -1;
        });
        const start = (page || 0) * (size || 20);
        const content = rows.slice(start, start + (size || 20));
        return ok({ content: content, totalElements: rows.length, totalPages: Math.ceil(rows.length / (size || 20)) });
    }

    async function diaryWeekly() {
        return ok(await weeklySummary(today()));
    }

    async function diaryTrend(days) {
        const n = Math.max(1, Math.min(days || 30, 90));
        const end = today();
        const start = addDays(end, -(n - 1));
        const all = await window.DB.all('foodDiaries');
        const profile = await getProfile();
        const result = [];
        for (let i = 0; i < n; i++) {
            const d = addDays(start, i);
            const items = all.filter(function (fd) { return fd.recordDate === d; });
            result.push(buildDailyDto(d, items, profile));
        }
        return ok(result);
    }

    async function diaryWeeklyCompare() {
        const thisWeek = await weeklySummary(today());
        const lastWeek = await weeklySummary(addDays(today(), -7));
        const tw = sumWeek(thisWeek);
        const lw = sumWeek(lastWeek);
        const diffCal = Math.round(tw.cal - lw.cal);
        const trend = diffCal > 100 ? 'up' : (diffCal < -100 ? 'down' : 'stable');
        return ok({
            thisWeek: {
                days: tw.days,
                totalCal: Math.round(tw.cal),
                totalProtein: Math.round(tw.pro * 10) / 10,
                totalCarbs: Math.round(tw.car * 10) / 10,
                totalFat: Math.round(tw.fat * 10) / 10
            },
            lastWeek: {
                days: lw.days,
                totalCal: Math.round(lw.cal),
                totalProtein: Math.round(lw.pro * 10) / 10,
                totalCarbs: Math.round(lw.car * 10) / 10,
                totalFat: Math.round(lw.fat * 10) / 10
            },
            calTrend: trend,
            calDiff: Math.abs(diffCal)
        });
    }

    async function addDiary(rec) {
        const row = Object.assign({}, rec, {
            mealType: normalizeMealType(rec.mealType),
            amountGram: rec.amountGram != null ? rec.amountGram : 0,
            recordDate: rec.recordDate || today(),
            createdAt: nowIso()
        });
        const id = await window.DB.put('foodDiaries', row);
        row.id = id;
        return ok(row);
    }

    async function updateDiary(id, rec) {
        const existing = await window.DB.get('foodDiaries', id);
        if (!existing) return fail('记录不存在');
        const updated = Object.assign({}, existing, rec, {
            mealType: normalizeMealType(rec.mealType),
            recordDate: rec.recordDate || existing.recordDate
        });
        await window.DB.put('foodDiaries', updated);
        return ok(updated);
    }

    async function deleteDiary(id) {
        await window.DB.del('foodDiaries', id);
        return ok(null);
    }

    /* ===== 推荐目标计算（Mifflin-St Jeor，严格对齐 NutrientGoalService） ===== */
    const PROTEIN_RANGE = {
        LOSE_WEIGHT: [1.6, 2.0], MAINTAIN: [0.8, 1.2], GAIN_WEIGHT: [1.2, 1.6],
        BUILD_MUSCLE: [1.8, 2.2], IMPROVE_HEALTH: [1.0, 1.4]
    };
    const FAT_RANGE = {
        LOSE_WEIGHT: [20, 25], MAINTAIN: [25, 30], GAIN_WEIGHT: [25, 35],
        BUILD_MUSCLE: [20, 25], IMPROVE_HEALTH: [25, 30]
    };
    const ACTIVITY_MULTIPLIER = {
        SEDENTARY: 1.2, LIGHT: 1.375, MODERATE: 1.55, ACTIVE: 1.725, VERY_ACTIVE: 1.9
    };
    const GOAL_ADJUSTMENT = {
        LOSE_WEIGHT: -500, MAINTAIN: 0, GAIN_WEIGHT: 300, BUILD_MUSCLE: 200, IMPROVE_HEALTH: 0
    };

    function isFemale(gender) {
        if (gender == null) return false;
        const s = String(gender);
        return s.toLowerCase() === 'female' || s === '女';
    }

    function buildGoalExplanation(healthGoal, cals, protein, carbs, fat, bmr, weightKg) {
        const goalLabel = healthGoal === 'LOSE_WEIGHT' ? '减脂'
            : healthGoal === 'GAIN_WEIGHT' ? '增重'
            : healthGoal === 'BUILD_MUSCLE' ? '增肌'
            : '维持健康';
        const perKg = weightKg > 0 ? protein / weightKg : 0;
        return '基于 Mifflin-St Jeor 公式，你的基础代谢约 **' + Math.round(bmr) + ' kcal/天**。' +
            '考虑到你的活动水平和「' + goalLabel + '」目标，推荐每日摄入约 **' + Math.round(cals) + ' kcal**。' +
            '蛋白质 **' + Math.round(protein) + ' g**（约 ' + perKg.toFixed(1) + ' g/kg）保证肌肉维持，' +
            '碳水 **' + Math.round(carbs) + ' g** 提供主要能量来源，' +
            '脂肪 **' + Math.round(fat) + ' g** 满足必需脂肪酸需求。';
    }

    function calculateGoals(payload) {
        const gender = (payload && payload.gender) ? payload.gender : 'MALE';
        const age = (payload && payload.age != null) ? Number(payload.age) : 30;
        const heightCm = (payload && payload.heightCm != null) ? Number(payload.heightCm) : 170;
        const weightKg = (payload && payload.weightKg != null) ? Number(payload.weightKg) : 65;
        const activityLevel = (payload && payload.activityLevel) ? String(payload.activityLevel).toUpperCase() : 'MODERATE';
        const healthGoal = (payload && payload.healthGoal) ? String(payload.healthGoal).toUpperCase() : 'MAINTAIN';

        let bmr;
        if (isFemale(gender)) {
            bmr = 10 * weightKg + 6.25 * heightCm - 5 * age - 161;
        } else {
            bmr = 10 * weightKg + 6.25 * heightCm - 5 * age + 5;
        }
        const activityMult = ACTIVITY_MULTIPLIER[activityLevel] != null ? ACTIVITY_MULTIPLIER[activityLevel] : 1.55;
        const tdee = bmr * activityMult;
        const adj = GOAL_ADJUSTMENT[healthGoal] != null ? GOAL_ADJUSTMENT[healthGoal] : 0;
        const targetCal = tdee + adj;

        const protRange = PROTEIN_RANGE[healthGoal] || [0.8, 1.2];
        const proteinG = Math.round(weightKg * ((protRange[0] + protRange[1]) / 2) * 10) / 10;
        const fatRange = FAT_RANGE[healthGoal] || [25, 30];
        const fatPct = (fatRange[0] + fatRange[1]) / 2;
        const fatG = Math.round(targetCal * fatPct / 100 / 9 * 10) / 10;
        const proteinCal = proteinG * 4;
        const fatCal = fatG * 9;
        const carbsCal = targetCal - proteinCal - fatCal;
        const carbsG = Math.round(Math.max(0, carbsCal / 4) * 10) / 10;

        const bmi = heightCm > 0 ? Math.round(weightKg / ((heightCm / 100) * (heightCm / 100)) * 10) / 10 : 0;
        const proteinPerKg = weightKg > 0 ? Math.round(proteinG / weightKg * 10) / 10 : 0;

        return ok({
            bmr: Math.round(bmr),
            tdee: Math.round(tdee),
            bmi: bmi,
            formula: 'Mifflin-St Jeor',
            recommendedCalories: Math.round(targetCal),
            recommendedProtein: proteinG,
            recommendedCarbs: carbsG,
            recommendedFat: fatG,
            proteinPerKg: proteinPerKg,
            explanation: buildGoalExplanation(healthGoal, targetCal, proteinG, carbsG, fatG, bmr, weightKg)
        });
    }

    async function recommendGoals() {
        const profile = await getProfile();
        if (!profile || !profile.gender || profile.age == null || profile.heightCm == null || profile.weightKg == null) {
            return fail('请先完善画像信息（性别、年龄、身高、体重）');
        }
        return calculateGoals(profile);
    }

    /* ===== 食物偏好 ===== */
    async function listPreferences() {
        const rows = await window.DB.all('foodPreferences');
        rows.sort(function (a, b) { return (a.createdAt || '') > (b.createdAt || '') ? -1 : 1; });
        return ok(rows);
    }

    async function setPreference(foodName, category, preference) {
        const pref = String(preference || '').toUpperCase();
        if (pref !== 'LIKE' && pref !== 'DISLIKE' && pref !== 'NEUTRAL') {
            return fail('偏好值只能是 LIKE、DISLIKE 或 NEUTRAL');
        }
        const existing = (await window.DB.allByIndex('foodPreferences', 'foodName', foodName))[0];
        if (pref === 'NEUTRAL') {
            if (existing) await window.DB.del('foodPreferences', existing.id);
            return ok(null);
        }
        if (existing) {
            const updated = Object.assign({}, existing, {
                preference: pref,
                category: category || existing.category,
                updatedAt: nowIso()
            });
            await window.DB.put('foodPreferences', updated);
            return ok(updated);
        }
        const row = { foodName: foodName, category: category || '', preference: pref, createdAt: nowIso() };
        const id = await window.DB.put('foodPreferences', row);
        row.id = id;
        return ok(row);
    }

    async function deletePreference(foodName) {
        const rows = await window.DB.allByIndex('foodPreferences', 'foodName', foodName);
        for (const r of rows) await window.DB.del('foodPreferences', r.id);
        return ok('已删除');
    }

    async function buildPreferenceContext() {
        const prefs = await window.DB.all('foodPreferences');
        const likes = prefs.filter(function (p) { return p.preference === 'LIKE'; }).map(function (p) { return p.foodName; });
        const dislikes = prefs.filter(function (p) { return p.preference === 'DISLIKE'; }).map(function (p) { return p.foodName; });
        if (likes.length === 0 && dislikes.length === 0) return '';
        let s = '\n\n【用户饮食偏好】\n';
        if (likes.length) s += '- 喜欢/适应的食物：' + likes.join('、') + '\n';
        if (dislikes.length) s += '- 不喜欢/需避开的食物：' + dislikes.join('、') + '\n';
        s += '请在推荐食谱时充分考虑以上偏好，优先推荐喜欢的食物，避开不喜欢的食物。';
        return s;
    }

    /* ===== 收藏食谱 ===== */
    function paged(content, page, size, totalElements) {
        const totalPages = Math.max(1, Math.ceil(totalElements / size));
        return {
            content: content,
            totalPages: totalPages,
            totalElements: totalElements,
            number: page,
            size: size,
            first: page === 0,
            last: page >= totalPages - 1
        };
    }

    async function listFavorites(page, size) {
        const rows = await window.DB.all('favoriteRecipes');
        rows.sort(function (a, b) { return (a.createdAt || '') > (b.createdAt || '') ? 1 : -1; });
        const p = page || 0, s = size || 20;
        const start = p * s;
        return ok(paged(rows.slice(start, start + s), p, s, rows.length));
    }

    async function checkFavorite(recipeName) {
        const rows = await window.DB.allByIndex('favoriteRecipes', 'recipeName', recipeName);
        return ok(rows.length > 0);
    }

    async function addFavorite(recipeName, recipeJson, summary) {
        const exists = (await window.DB.allByIndex('favoriteRecipes', 'recipeName', recipeName)).length > 0;
        if (exists) return fail('该食谱已收藏');
        const row = { recipeName: recipeName, recipeJson: recipeJson, summary: summary, createdAt: nowIso() };
        const id = await window.DB.put('favoriteRecipes', row);
        row.id = id;
        return ok(row);
    }

    async function removeFavorite(id) {
        await window.DB.del('favoriteRecipes', id);
        return ok('已取消收藏');
    }

    async function removeFavoriteByName(recipeName) {
        const rows = await window.DB.allByIndex('favoriteRecipes', 'recipeName', recipeName);
        for (const r of rows) await window.DB.del('favoriteRecipes', r.id);
        return ok('已取消收藏');
    }

    /* ===== 食谱本 ===== */
    function normalizeMealTypeEn(raw) {
        if (raw == null || String(raw).trim() === '') return 'lunch';
        const s = String(raw).trim().toLowerCase();
        if (s.indexOf('早') >= 0 || s.indexOf('breakfast') >= 0) return 'breakfast';
        if (s.indexOf('午') >= 0 || s.indexOf('lunch') >= 0) return 'lunch';
        if (s.indexOf('晚') >= 0 || s.indexOf('dinner') >= 0) return 'dinner';
        if (s.indexOf('加餐') >= 0 || s.indexOf('snack') >= 0) return 'snack';
        return 'lunch';
    }

    async function saveRecipeBook(dto) {
        if (!dto || !dto.name || String(dto.name).trim() === '') return fail('食谱名称不能为空');
        const row = {
            name: String(dto.name).trim(),
            description: dto.description || '',
            mealType: normalizeMealTypeEn(dto.mealType),
            ingredientsText: dto.ingredientsText || '',
            stepsText: dto.stepsText || '',
            calories: dto.calories != null ? Number(dto.calories) : null,
            proteinGrams: dto.proteinGrams != null ? Number(dto.proteinGrams) : null,
            carbsGrams: dto.carbsGrams != null ? Number(dto.carbsGrams) : null,
            fatGrams: dto.fatGrams != null ? Number(dto.fatGrams) : null,
            tags: dto.tags || '',
            createdAt: nowIso()
        };
        const id = await window.DB.put('recipeBooks', row);
        row.id = id;
        return ok(row);
    }

    async function listRecipeBook(page, size, mealType) {
        let rows = await window.DB.all('recipeBooks');
        if (mealType) {
            const mt = normalizeMealTypeEn(mealType);
            rows = rows.filter(function (r) { return r.mealType === mt; });
        }
        rows.sort(function (a, b) { return (a.createdAt || '') > (b.createdAt || '') ? 1 : -1; });
        const p = page || 0, s = size || 20;
        const start = p * s;
        return ok(paged(rows.slice(start, start + s), p, s, rows.length));
    }

    async function deleteRecipeBook(id) {
        await window.DB.del('recipeBooks', id);
        return ok('Deleted');
    }

    async function useRecipe(id) {
        const recipe = await window.DB.get('recipeBooks', id);
        if (!recipe) return fail('食谱不存在');
        const row = {
            foodName: recipe.name,
            mealType: normalizeMealType(recipe.mealType),
            amountGram: 100,
            calories: recipe.calories != null ? recipe.calories : 0,
            protein: recipe.proteinGrams != null ? recipe.proteinGrams : 0,
            carbs: recipe.carbsGrams != null ? recipe.carbsGrams : 0,
            fat: recipe.fatGrams != null ? recipe.fatGrams : 0,
            note: '来自食谱本：' + recipe.name,
            recordDate: today(),
            createdAt: nowIso()
        };
        const newId = await window.DB.put('foodDiaries', row);
        row.id = newId;
        return ok(row);
    }

    /* ===== 推荐历史 ===== */
    function parseJson(v) {
        if (v == null) return null;
        try { return JSON.parse(v); } catch (e) { return null; }
    }

    function toHistorySummary(record) {
        let summary = null, recipesCount = 0;
        const root = parseJson(record.responseJson);
        if (root) {
            summary = root.summary || null;
            if (Array.isArray(root.recipes)) recipesCount = root.recipes.length;
        }
        return {
            id: record.id,
            aiProvider: record.aiProvider || '',
            summary: summary,
            recipesCount: recipesCount,
            createdAt: record.createdAt
        };
    }

    async function saveHistory(profile, response, aiProvider) {
        const row = {
            profileJson: typeof profile === 'string' ? profile : JSON.stringify(profile || {}),
            responseJson: typeof response === 'string' ? response : JSON.stringify(response || {}),
            aiProvider: aiProvider || (response && response.aiProvider) || '',
            createdAt: nowIso()
        };
        const id = await window.DB.put('recommendationRecords', row);
        row.id = id;
        return row;
    }

    async function listHistory(page, size, keyword) {
        let rows = await window.DB.all('recommendationRecords');
        const q = (keyword || '').trim();
        if (q) {
            rows = rows.filter(function (r) {
                return (r.responseJson || '').toLowerCase().indexOf(q.toLowerCase()) >= 0;
            });
        }
        rows.sort(function (a, b) { return (a.createdAt || '') > (b.createdAt || '') ? 1 : -1; });
        const p = page || 0, s = size || 10;
        const start = p * s;
        const content = rows.slice(start, start + s).map(toHistorySummary);
        return ok({
            content: content,
            page: p,
            size: s,
            totalElements: rows.length,
            totalPages: Math.max(0, Math.ceil(rows.length / s)),
            first: p === 0,
            last: p >= Math.max(0, Math.ceil(rows.length / s)) - 1
        });
    }

    // 兼容历史数据：主键曾被写成字符串时（"12"），按字符串兜底扫描一次
    async function findHistoryRecord(id) {
        const direct = await window.DB.get('recommendationRecords', id);
        if (direct) return direct;
        const rows = await window.DB.all('recommendationRecords');
        for (let i = 0; i < rows.length; i++) {
            if (String(rows[i].id) === String(id)) return rows[i];
        }
        return null;
    }

    async function getHistoryDetail(id) {
        const record = await findHistoryRecord(id);
        if (!record) return fail('记录不存在');
        return ok({
            id: record.id,
            profile: parseJson(record.profileJson),
            recommendation: parseJson(record.responseJson),
            aiProvider: record.aiProvider || '',
            createdAt: record.createdAt
        });
    }

    async function deleteHistory(id) {
        const record = await findHistoryRecord(id);
        if (!record) return fail('记录不存在');
        await window.DB.del('recommendationRecords', record.id);
        const left = await window.DB.get('recommendationRecords', record.id);
        if (left) return fail('删除失败，请重试');
        return ok('删除成功');
    }

    /* ===== 冰箱有料 ===== */
    const FRIDGE_NOISE = /.*(?:换一批|别管|不用管|不管|忽略|别用|不要用|存货|推荐|一批|能做什么|能做的|怎么|帮我|给我).*/;

    function isValidIngredient(s) {
        if (s == null || String(s).trim() === '') return false;
        const t = String(s).trim();
        if (t.length > 15) return false;
        return !FRIDGE_NOISE.test(t);
    }

    function parseQuantity(raw) {
        const m = /^(\d+(?:\.\d+)?)\s*(g|克|kg|公斤|斤|个|只|盒|包|瓶|ml|毫升|升)/.exec(String(raw || ''));
        if (!m) return null;
        let val = parseFloat(m[1]);
        let unit = m[2];
        if (unit === '公斤' || unit === 'kg') { val *= 1000; unit = 'g'; }
        else if (unit === '斤') { val *= 500; unit = 'g'; }
        if (isNaN(val)) return null;
        return { amountGram: Math.round(val), unit: unit };
    }

    async function fridgeList() {
        const rows = await window.DB.all('fridgeItems');
        rows.sort(function (a, b) { return (a.createdAt || '') > (b.createdAt || '') ? 1 : -1; });
        return ok(rows.map(function (r) { return r.ingredient; }).filter(isValidIngredient));
    }

    async function fridgeListItems() {
        const rows = await window.DB.all('fridgeItems');
        rows.sort(function (a, b) { return (a.createdAt || '') > (b.createdAt || '') ? 1 : -1; });
        return ok(rows.filter(function (r) { return isValidIngredient(r.ingredient); }).map(function (r) {
            return {
                ingredient: r.ingredient,
                amountGram: r.amountGram != null ? r.amountGram : null,
                unit: r.unit || null,
                expiryDate: r.expiryDate || null
            };
        }));
    }

    async function fridgeRemember(ingredients) {
        const all = await window.DB.all('fridgeItems');
        let added = 0;
        for (const raw of (ingredients || [])) {
            const ingredient = String(raw).trim();
            if (!ingredient) continue;
            if (!isValidIngredient(ingredient)) continue;
            if (all.some(function (r) { return r.ingredient.toLowerCase() === ingredient.toLowerCase(); })) continue;
            const qty = parseQuantity(ingredient);
            const item = { ingredient: ingredient, createdAt: nowIso() };
            if (qty) { item.amountGram = qty.amountGram; item.unit = qty.unit; }
            const id = await window.DB.put('fridgeItems', item);
            item.id = id;
            all.push(item);
            added++;
        }
        return ok(added);
    }

    async function fridgeForgetOne(ingredient) {
        const all = await window.DB.all('fridgeItems');
        const target = String(ingredient).trim().toLowerCase();
        for (const r of all) {
            if (r.ingredient.toLowerCase() === target) await window.DB.del('fridgeItems', r.id);
        }
        return ok('ok');
    }

    async function fridgeForgetAll() {
        await window.DB.clear('fridgeItems');
        return ok('ok');
    }

    async function buildFridgeContext() {
        const items = (await fridgeList()).data;
        if (!items || items.length === 0) return '';
        return '\n\n【用户冰箱里现有食材】\n' + items.join('、') + '\n生成推荐时尽量优先使用以上食材。';
    }

    /* ===== AI 人设标签 ===== */
    async function listPersonaTags() {
        const rows = await window.DB.all('userAiPersonas');
        rows.sort(function (a, b) { return (a.createdAt || '') > (b.createdAt || '') ? 1 : -1; });
        return ok(rows.map(function (r) { return r.tagName; }));
    }

    async function addPersonaTag(tagName) {
        if (!tagName || String(tagName).trim() === '') return fail('标签不能为空');
        let t = String(tagName).trim();
        if (t.length > 60) t = t.substring(0, 60);
        const all = await window.DB.all('userAiPersonas');
        if (all.some(function (r) { return r.tagName === t; })) return fail('标签「' + t + '」已存在');
        const row = { tagName: t, createdAt: nowIso() };
        const id = await window.DB.put('userAiPersonas', row);
        row.id = id;
        return ok(row);
    }

    async function removePersonaTag(id) {
        await window.DB.del('userAiPersonas', id);
        return ok(null);
    }

    async function removePersonaTagByName(tagName) {
        const all = await window.DB.all('userAiPersonas');
        for (const r of all) {
            if (r.tagName === tagName) await window.DB.del('userAiPersonas', r.id);
        }
        return ok(null);
    }

    async function clearPersonaTags() {
        await window.DB.clear('userAiPersonas');
        return ok(null);
    }

    async function buildPersonaContext() {
        const tags = (await listPersonaTags()).data;
        if (!tags || tags.length === 0) return null;
        return '【AI 角色设定·请融入回复风格】' + tags.join('、') + '\n';
    }

    /* ===== 本地食物库（RAG） ===== */
    let _foodDb = null;
    let _foodDbPromise = null;

    async function loadFoodDb() {
        if (_foodDb) return _foodDb;
        if (_foodDbPromise) return _foodDbPromise;
        _foodDbPromise = (async function () {
            const paths = ['data/food_nutrition.json', 'frontend/data/food_nutrition.json'];
            for (const p of paths) {
                try {
                    const res = await fetch(p);
                    if (res.ok) {
                        const json = await res.json();
                        _foodDb = Array.isArray(json) ? json : [];
                        return _foodDb;
                    }
                } catch (e) { /* 尝试下一个路径 */ }
            }
            _foodDb = [];
            return _foodDb;
        })();
        return _foodDbPromise;
    }

    function toNum(v) { const n = Number(v); return isNaN(n) ? 0 : n; }
    function round1(v) { return Math.round(v * 10) / 10; }
    function round2(v) { return Math.round(v * 10) / 10; }
    function nz(d) { return d == null ? 0 : d; }
    function pctInt(a, b) { return b <= 0 ? 0 : Math.round(a / b * 100); }

    function toGram(qty, unit) {
        switch (unit) {
            case 'kg': case '公斤': case '千克': return qty * 1000;
            case '斤': return qty * 500;
            case '两': return qty * 50;
            case 'ml': case '毫升': case 'cc': return qty;
            case '升': case 'l': case 'L': return qty * 1000;
            case '个': case '只': return qty * 100;
            case '颗': return qty * 100;
            case '份': return qty * 200;
            case '碗': case '碗饭': return qty * 250;
            case '盘': return qty * 300;
            case '杯': return qty * 250;
            case '勺': return qty * 10;
            case '瓶': return qty * 500;
            case '盒': return qty * 250;
            case '袋': return qty * 100;
            case '片': return qty * 20;
            case '根': return qty * 100;
            case '条': return qty * 100;
            default: return qty;
        }
    }

    // 常见食物的「一个/一根/一片」实际克重（数据库只有每 100g，缺单件重量）
    const UNIT_GRAM_OVERRIDE = {
        '鸡蛋': { '个': 50, '只': 50, '颗': 50 },
        '香蕉': { '根': 120, '个': 120, '只': 120 },
        '苹果': { '个': 200, '只': 200 },
        '橙子': { '个': 180, '只': 180 },
        '玉米': { '根': 200, '个': 200 },
        '红薯': { '个': 200, '根': 200 },
        '馒头': { '个': 100 },
        '包子': { '个': 100 },
        '饺子': { '个': 20, '只': 20 },
        '全麦面包': { '片': 35 },
        '面白面包': { '片': 35 },
        '牛奶（全脂）': { '杯': 250, '盒': 250, '瓶': 500, '袋': 200 },
        '牛奶（低脂）': { '杯': 250, '盒': 250, '瓶': 500, '袋': 200 },
        '酸奶（原味）': { '杯': 150, '盒': 150 },
        '豆腐': { '块': 200 },
        '三文鱼': { '块': 150, '片': 30 },
        '鸡胸肉': { '块': 200, '片': 50 }
    };

    // 数量 + 单位：支持 200g / 0.5kg / 两个 / 半碗 / 250ml / 一碗
    const QTY_UNIT_RE = /(\d+(?:\.\d+)?|[一二两三四五六七八九十]+|半)\s*(kg|公斤|千克|g|克|ml|毫升|cc|升|l|L|斤|两|个|只|颗|份|碗|盘|杯|勺|瓶|盒|袋|片|根|条)/;

    function qtyTextToNumber(txt) {
        if (txt === '半') return 0.5;
        if (/^\d/.test(txt)) { const n = parseFloat(txt); return isNaN(n) ? 0 : n; }
        const n = chineseNumberToInt(txt);
        return n > 0 ? n : 0;
    }

    function gramsFor(qtyTxt, unit, entry) {
        let qty = qtyTextToNumber(qtyTxt);
        if (!(qty > 0)) qty = 1;
        const override = entry && UNIT_GRAM_OVERRIDE[entry.name];
        if (override && override[unit]) return qty * override[unit];
        return toGram(qty, unit);
    }

    // 去掉餐次、时间、动词等噪音，只留食物名，便于命中食物库
    function stripFoodNoise(s) {
        return String(s)
            .replace(/(早餐|早饭|早上|早晨|上午|午餐|午饭|中餐|中午|晚餐|晚饭|晚上|夜里|加餐|夜宵|宵夜|今天|今日|昨天|昨日|前天|刚刚|刚才|我)/g, ' ')
            .replace(/(吃掉|吃了|吃点|吃|喝了|喝掉|喝完|喝|来了|来|大概|大约|差不多|左右|一共|总共|又|还)/g, ' ')
            .replace(/[，,。.、；;！!？?~～]+/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
    }

    function guessMealTypeForFood(cat) {
        if (!cat) return 'snack';
        if (cat === '主食' || cat === '肉类' || cat === '豆制品' || cat === '家常菜') return 'lunch';
        if (cat === '蔬菜' || cat === '水果') return 'snack';
        if (cat === '乳制品') return 'breakfast';
        if (cat === '坚果') return 'snack';
        return 'snack';
    }

    // 复合菜名（牛肉面、鸡蛋饼、牛奶燕麦粥…）不能只按主料记热量，留给 AI 估算
    const DISH_NOUNS = ['面', '饭', '汤', '粥', '饼', '粉', '馒头', '包子', '饺', '卷', '糕',
        '派', '堡', '沙拉', '汁', '酱', '炒', '拌', '烤', '红烧', '卤', '火锅', '卷饼', '三明治'];

    function hasDishNoun(query, matchedName) {
        const residual = matchedName ? String(query).split(String(matchedName).toLowerCase()).join('') : String(query);
        return DISH_NOUNS.some(function (noun) { return residual.indexOf(noun) >= 0; });
    }

    function lookupFood(foodName) {
        if (!_foodDb || !foodName) return null;
        const lower = String(foodName).toLowerCase().trim();
        if (!lower) return null;

        // 1) 名称精确
        for (const f of _foodDb) {
            if (!f.name) continue;
            if (String(f.name).toLowerCase() === lower) return f;
        }
        // 2) 名称包含：取最长命中
        let best = null;
        let bestLen = 0;
        for (const f of _foodDb) {
            if (!f.name) continue;
            const n = String(f.name).toLowerCase();
            if (lower.indexOf(n) >= 0 && n.length > bestLen) { best = f; bestLen = n.length; }
        }
        if (best && !hasDishNoun(lower, best.name)) return best;

        // 3) 别名：先精确，再取最长包含
        for (const f of _foodDb) {
            if (!f.aliases || !f.aliases.length) continue;
            for (const alias of f.aliases) {
                if (String(alias).toLowerCase() === lower) return f;
            }
        }
        best = null;
        bestLen = 0;
        for (const f of _foodDb) {
            if (!f.aliases || !f.aliases.length) continue;
            for (const alias of f.aliases) {
                const al = String(alias).toLowerCase();
                if (!al) continue;
                if (lower.indexOf(al) >= 0 && al.length > bestLen) { best = f; bestLen = al.length; }
            }
        }
        if (best && !hasDishNoun(lower, best.name)) return best;
        return null;
    }

    function tryLocalRecognize(description) {
        if (!description || !String(description).trim()) return null;
        const raw = String(description).trim();

        // 1) 在整句话里找份量（不再要求写在开头）
        const qm = QTY_UNIT_RE.exec(raw);
        let quantityTxt = null, unit = null, foodPart = raw;
        if (qm) {
            quantityTxt = qm[1];
            unit = qm[2];
            // 分量本身不属于食物名，先摘掉再匹配食物
            foodPart = (raw.substring(0, qm.index) + ' ' + raw.substring(qm.index + qm[0].length)).trim();
        }

        // 2) 用去掉噪音后的文本匹配食物库，匹配不到再退回原文
        const cleaned = stripFoodNoise(foodPart);
        let entry = lookupFood(cleaned);
        if (!entry) entry = lookupFood(foodPart);
        if (!entry) entry = lookupFood(raw);
        if (!entry) return null;

        // 3) 换算克重：认不出份量时按 100g，但份量能认出就严格按用户说的来
        const gramEquivalent = quantityTxt
            ? gramsFor(quantityTxt, unit, entry)
            : 100;
        const meal = extractMealType(raw) || guessMealTypeForFood(entry.category);
        const ratio = gramEquivalent / 100.0;
        const per = entry.per100g || {};
        return {
            foodName: entry.name,
            mealType: meal,
            calories: round2((per.calories || 0) * ratio),
            proteinGrams: round2((per.protein || 0) * ratio),
            carbsGrams: round2((per.carbs || 0) * ratio),
            fatGrams: round2((per.fat || 0) * ratio),
            servingSize: gramEquivalent,
            source: 'local-db'
        };
    }

    function segments(text) {
        const segs = {};
        if (!text) return [];
        const parts = String(text).split(/[^\u4e00-\u9fa5A-Za-z0-9]+/);
        for (const part of parts) {
            if (part.length < 2) continue;
            const maxLen = Math.min(4, part.length);
            for (let len = 2; len <= maxLen; len++) {
                for (let i = 0; i + len <= part.length; i++) {
                    segs[part.substring(i, i + len)] = true;
                }
            }
        }
        return Object.keys(segs);
    }

    function keywordHits(doc, query) {
        let hit = 0;
        const seen = {};
        for (const seg of segments(doc)) {
            if (seg.length < 2 || seg.length > 4) continue;
            if (!seen[seg] && query.indexOf(seg) >= 0) { seen[seg] = true; hit += 1; }
        }
        return hit;
    }

    function scoreFood(f, query) {
        const name = f.name || '';
        const category = f.category || '';
        let score = 0;
        if (name && query.indexOf(name) >= 0) score += 4;
        else if (query.length >= 2 && name && name.indexOf(query) >= 0) score += 2.5;
        if (f.aliases) {
            for (const a of f.aliases) {
                const alias = String(a);
                if (!alias) continue;
                if (query.indexOf(alias) >= 0) score += 3;
                else if (query.length >= 2 && alias.indexOf(query) >= 0) score += 2;
            }
        }
        if (category && query.indexOf(category) >= 0) score += 2;
        score += keywordHits(name, query);
        return score;
    }

    function formatFood(f) {
        const per = f.per100g || {};
        return '- ' + f.name + ' (100g): cal' + Math.round(per.calories || 0) + ', pro' + round1(per.protein || 0) + 'g, carb' + round1(per.carbs || 0) + 'g, fat' + round1(per.fat || 0) + 'g, fiber' + round1(per.fiber || 0) + 'g\n';
    }

    function retrieveFoods(query) {
        if (!_foodDb || !_foodDb.length || !query || !String(query).trim()) return '';
        const scored = _foodDb.slice().sort(function (a, b) { return scoreFood(b, query) - scoreFood(a, query); });
        let sb = '';
        let count = 0;
        for (const f of scored) {
            if (scoreFood(f, query) <= 0) break;
            sb += formatFood(f);
            count++;
            if (count >= 5) break;
        }
        return sb;
    }

    async function buildInjectedContext(userQuery) {
        if (!userQuery || !String(userQuery).trim()) return '';
        await loadFoodDb();
        const foodInfo = retrieveFoods(userQuery);
        if (!foodInfo) return '';
        return '\n=== Food Nutrition Data (authoritative, do not fabricate) ===\n' + foodInfo;
    }

    /* ===== AI Prompt 模板（严格对齐后端） ===== */
    const FOOD_RECOGNITION_PROMPT = '你是营养分析专家。用户会描述一种食物（含份量），你需要分析其营养成分并严格返回 JSON：\n' +
        '{\n' +
        '  "foodName": "食物名称",\n' +
        '  "mealType": "餐次(breakfast/lunch/dinner/snack)",\n' +
        '  "calories": 热量数值(kcal),\n' +
        '  "proteinGrams": 蛋白质含量(g),\n' +
        '  "carbsGrams": 碳水含量(g),\n' +
        '  "fatGrams": 脂肪含量(g),\n' +
        '  "servingSize": 份量(g)\n' +
        '}\n' +
        '根据食物描述和常见营养数据估算，只返回 JSON，不要任何解释。';

    const COACH_SYSTEM_PROMPT = '你是贴心且专业的 AI 营养教练。性格温和、语气亲切、实用主义。\n' +
        '你非常清楚用户"今天已吃了什么、本想要摄入多少"的实时状态，因此你的建议永远是围绕"当前剩余配额"展开的：\n' +
        '- 如果有用户刚吃的食物，先简短认可，再指出它对今天配额的影响\n' +
        '- 给出今天接下来"吃什么、吃多少"的最优解，重点是即时可用\n' +
        '- 如果某项营养素已经接近目标，提醒别超；如果还差很多，给出低成本补齐食物的建议\n' +
        '只输出建议正文，不要废话，不要使用 Markdown 标题或代码块。';

    const FRIDGE_SYSTEM_PROMPT = '你是擅长"就地取材"的 AI 营养师。用户给出家里现有的食材，你必须：\n' +
        '1. 只用这些食材（数量不足可搭配少量家中常备基础料：油、盐、葱姜蒜、酱油等），不要另外采购\n' +
        '2. 结合用户近期营养缺口与健康目标，优先用现有食材补齐缺口\n' +
        '3. 每道菜必须包含 1 句"为什么推荐给你"（贴合用户缺口/口味/健康目标）\n' +
        '4. 严格返回以下 JSON（用 ```json``` 包裹，不要有多余逗号）：\n' +
        '{\n' +
        '  "summary": "整体说明（1-2句，包含缺口回应的思路）",\n' +
        '  "nutritionalAdvice": { "dailyCalories": 数值, "proteinGrams": 数值, "carbsGrams": 数值, "fatGrams": 数值, "bmiCategory": "分类", "metabolismNote": "说明" },\n' +
        '  "recipes": [ { "name": "菜名", "description": "为什么推荐给你（1句，说明针对哪个缺口）", "ingredients": ["食材(含分量)"], "steps": ["步骤"], "tags": ["标签"], "estimatedTime": "用时", "difficulty": "简单/中等/困难", "nutritionalInfo": {"calories": 数值, "protein": 数值, "carbs": 数值, "fat": 数值} } ],\n' +
        '  "generalTips": ["3-5条建议"]\n' +
        '}';

    const RECIPE_SYSTEM_PROMPT = '你是资深营养师AI助手，拥有丰富的临床营养学经验。你必须严格返回一个 JSON 对象（用 ```json``` 代码块包裹），包含以下字段：\n' +
        '{\n' +
        '  "summary": "用户营养状况概要，包含对近期饮食数据的分析（2-3句话）",\n' +
        '  "nutritionalAdvice": { "dailyCalories": 数值, "proteinGrams": 数值, "carbsGrams": 数值, "fatGrams": 数值, "bmiCategory": "偏瘦/正常/超重/肥胖", "metabolismNote": "代谢及营养分析说明" },\n' +
        '  "recipes": [ { "name": "菜名", "description": "为什么要推荐这道菜", "ingredients": ["食材1(含分量)"], "steps": ["步骤"], "tags": ["标签"], "estimatedTime": "用时", "difficulty": "简单/中等/困难", "nutritionalInfo": {"calories": 数值, "protein": 数值, "carbs": 数值, "fat": 数值} } ],\n' +
        '  "generalTips": ["3-5条建议"]\n' +
        '}';

    const WEEKLY_REPORT_SYSTEM_PROMPT = '你是一位专业的营养师与健康管理助手。请根据用户本周的健康数据（饮食、体重、饮水、目标），' +
        '生成一份温暖、具体、可执行的一周健康报告。必须使用 Markdown 输出，包含四个二级标题小节：' +
        '## 本周概览、## 饮食分析、## 体重与饮水、## 下周建议。' +
        '语言亲切自然、避免说教和空话，建议要具体可落地，全文控制在 500 字以内。';

    /* ===== 食物识别（对齐 FoodRecognizerService） ===== */
    async function recognizeFood(description) {
        await loadFoodDb();
        const local = tryLocalRecognize(description);
        if (local) {
            return ok({
                foodName: local.foodName,
                mealType: local.mealType,
                calories: local.calories,
                proteinGrams: local.proteinGrams,
                carbsGrams: local.carbsGrams,
                fatGrams: local.fatGrams,
                servingSize: local.servingSize,
                source: 'local-db'
            });
        }
        try {
            const cfg = await window.AI.getConfig();
            if (!cfg.key) return localFoodFallback(description);
            const result = await window.AI.jsonResult([
                { role: 'system', content: FOOD_RECOGNITION_PROMPT },
                { role: 'user', content: '请分析以下食物描述的营养成分：' + description }
            ], { maxTokens: 300, temperature: 0.1 });
            return ok({
                foodName: result.foodName || description,
                mealType: result.mealType || guessMealTypeForFood(''),
                calories: toNum(result.calories),
                proteinGrams: toNum(result.proteinGrams),
                carbsGrams: toNum(result.carbsGrams),
                fatGrams: toNum(result.fatGrams),
                servingSize: toNum(result.servingSize),
                source: 'ai'
            });
        } catch (e) {
            return localFoodFallback(description);
        }
    }

    function localFoodFallback(description) {
        const d = String(description || '');
        // 库里没有这道菜时，也要把「吃了/一碗」这类噪音摘掉，别把整句话当菜名
        let name = stripFoodNoise(d)
            .replace(/(一|两|三|四|五|六|七|八|九|十|半|\d+(?:\.\d+)?)\s*(kg|g|克|公斤|千克|斤|两|毫升|ml|cc|升|l|个|只|颗|份|碗|盘|杯|勺|瓶|盒|袋|片|根|条)/gi, ' ')
            .replace(/\s+/g, ' ')
            .trim() || '未知食物';
        let calories = 150, protein = 8, carbs = 15, fat = 6, serving = 200, meal = 'snack';
        if (d.indexOf('饭') >= 0 || d.indexOf('米') >= 0) {
            calories = 260; protein = 5; carbs = 55; fat = 1.5; serving = 200; meal = 'lunch';
        } else if (d.indexOf('肉') >= 0 || d.indexOf('鸡') >= 0) {
            calories = 220; protein = 35; carbs = 2; fat = 8; serving = 150; meal = 'lunch';
        }
        return ok({
            foodName: name,
            mealType: extractMealType(d) || meal,
            calories: calories,
            proteinGrams: protein,
            carbsGrams: carbs,
            fatGrams: fat,
            servingSize: serving,
            source: 'mock'
        });
    }

    /* ===== 营养缺口（对齐 AiCoachService.getNutritionGap） ===== */
    let _gapFingerprint = null;
    let _gapInsight = null;

    function buildGapItems(gap, nutrient, percent, target, proteinLike) {
        if (percent == null || percent <= 0) return;
        const item = {};
        if (percent < 85) {
            item.nutrient = nutrient; item.issue = '偏低'; item.percent = percent;
            item.suggestion = suggestionFor(nutrient, true, proteinLike);
            gap.deficiencies.push(item);
        } else if (percent > 115) {
            item.nutrient = nutrient; item.issue = '偏高'; item.percent = percent;
            item.suggestion = suggestionFor(nutrient, false, proteinLike);
            gap.surpluses.push(item);
        }
    }

    function suggestionFor(nutrient, low, proteinLike) {
        if (proteinLike) return low ? '优先补充瘦肉、蛋、豆制品、奶制品等优质蛋白' : '减少高蛋白动物性食物，均衡植物蛋白';
        if (nutrient === '热量') return low ? '适当增加一份主食或健康加餐' : '控制总热量，减少精制碳水和油炸';
        if (nutrient === '碳水') return low ? '补充全谷物、薯类、水果等复合碳水' : '减少精制米面糖，用粗粮替代';
        if (nutrient === '脂肪') return low ? '适量补充坚果、牛油果、深海鱼等好脂肪' : '少油少煎炸，多用蒸煮炖';
        return '';
    }

    function buildLocalInsight(gap) {
        const lows = [], highs = [];
        (gap.deficiencies || []).forEach(function (item) { lows.push(item.nutrient + ' ' + Math.round(item.percent) + '%'); });
        (gap.surpluses || []).forEach(function (item) { highs.push(item.nutrient + ' ' + Math.round(item.percent) + '%'); });
        if (!lows.length && !highs.length) return '近 7 日各大营养素都在合理区间，保持当前饮食结构即可。';
        let sb = '近 7 日';
        if (lows.length) sb += '偏低：' + lows.join('、');
        if (lows.length && highs.length) sb += '；';
        if (highs.length) sb += '偏高：' + highs.join('、');
        sb += '。优先补足偏低营养素，并适当控制偏高项。';
        return sb;
    }

    function computeGapFingerprint(gap) {
        return Math.round(nz(gap.trackedDays)) + '|' + Math.round(nz(gap.avgCalories)) + '|' + Math.round(nz(gap.avgProtein)) + '|' +
            Math.round(nz(gap.avgCarbs)) + '|' + Math.round(nz(gap.avgFat)) + '|' +
            Math.round(nz(gap.calPercent)) + '|' + Math.round(nz(gap.proteinPercent)) + '|' +
            Math.round(nz(gap.carbsPercent)) + '|' + Math.round(nz(gap.fatPercent));
    }

    async function interpretGap(gap) {
        try {
            const cfg = await window.AI.getConfig();
            if (!cfg.key) return buildLocalInsight(gap);
            let sb = '用户近7日营养达标情况：\n';
            sb += '- 热量 ' + Math.round(nz(gap.calPercent)) + '% · 蛋白质 ' + Math.round(nz(gap.proteinPercent)) + '% · 碳水 ' + Math.round(nz(gap.carbsPercent)) + '% · 脂肪 ' + Math.round(nz(gap.fatPercent)) + '%\n';
            (gap.deficiencies || []).forEach(function (d) { sb += '- ' + d.nutrient + d.issue + '，实际 ' + Math.round(d.percent) + '%\n'; });
            (gap.surpluses || []).forEach(function (s) { sb += '- ' + s.nutrient + s.issue + '，实际 ' + Math.round(s.percent) + '%\n'; });
            sb += '请用中文解读这些缺口，给出 2-4 条可执行的调整建议。请参考中国居民膳食指南的权威建议。';
            const ragCtx = await buildInjectedContext(sb);
            if (ragCtx) sb += '\n' + ragCtx;
            const insight = await window.AI.chat([
                { role: 'system', content: COACH_SYSTEM_PROMPT },
                { role: 'user', content: sb }
            ], { maxTokens: 700, temperature: 0.6 });
            return (insight && insight.trim()) ? insight : buildLocalInsight(gap);
        } catch (e) {
            return buildLocalInsight(gap);
        }
    }

    async function coachGap() {
        const weekly = await weeklySummary(today());
        const gap = { trackedDays: 0, deficiencies: [], surpluses: [] };
        let c = 0, p = 0, cb = 0, f = 0, cg = 0, pg = 0, cbg = 0, fg = 0, goalDays = 0;
        weekly.forEach(function (d) {
            if (d.totalItems > 0) {
                gap.trackedDays++;
                c += nz(d.totalCalories); p += nz(d.totalProtein);
                cb += nz(d.totalCarbs); f += nz(d.totalFat);
            }
            if (d.calorieGoal != null) {
                goalDays++; cg += nz(d.calorieGoal); pg += nz(d.proteinGoal);
                cbg += nz(d.carbsGoal); fg += nz(d.fatGoal);
            }
        });
        if (gap.trackedDays === 0) {
            gap.aiInsight = '近 7 日还没有食物记录，先去「食物日记」记几餐，我就能为你看清营养缺口。';
            return ok(gap);
        }
        gap.avgCalories = round1(c / gap.trackedDays);
        gap.avgProtein = round1(p / gap.trackedDays);
        gap.avgCarbs = round1(cb / gap.trackedDays);
        gap.avgFat = round1(f / gap.trackedDays);
        if (goalDays > 0) {
            const avgCg = cg / goalDays, avgPg = pg / goalDays, avgCbg = cbg / goalDays, avgFg = fg / goalDays;
            gap.targetCalories = round1(avgCg);
            gap.targetProtein = round1(avgPg);
            gap.targetCarbs = round1(avgCbg);
            gap.targetFat = round1(avgFg);
            gap.calPercent = pctInt(gap.avgCalories, avgCg);
            gap.proteinPercent = pctInt(gap.avgProtein, avgPg);
            gap.carbsPercent = pctInt(gap.avgCarbs, avgCbg);
            gap.fatPercent = pctInt(gap.avgFat, avgFg);
        }
        buildGapItems(gap, '热量', gap.calPercent, gap.targetCalories, false);
        buildGapItems(gap, '蛋白质', gap.proteinPercent, gap.targetProtein, true);
        buildGapItems(gap, '碳水', gap.carbsPercent, gap.targetCarbs, false);
        buildGapItems(gap, '脂肪', gap.fatPercent, gap.targetFat, false);

        const fp = computeGapFingerprint(gap);
        if (fp === _gapFingerprint && _gapInsight) {
            gap.aiInsight = _gapInsight;
        } else {
            gap.aiInsight = await interpretGap(gap);
            if (!gap.aiInsight || !gap.aiInsight.trim()) gap.aiInsight = buildLocalInsight(gap);
            _gapFingerprint = fp;
            _gapInsight = gap.aiInsight;
        }
        return ok(gap);
    }

    /* ===== AI 教练反馈（对齐 AiCoachService.getCoachFeedback） ===== */
    function formatProfileForAi(p) {
        if (!p) return '未提供';
        const tastes = (p.tastePreferences && p.tastePreferences.length) ? p.tastePreferences.join('、') : '未知';
        const allergies = (p.foodAllergies && p.foodAllergies.length) ? p.foodAllergies.join('、') : '无';
        return (p.gender || '未知') + '，' + (p.age != null ? p.age : '未知') + '岁，' +
            (p.heightCm != null ? Math.round(p.heightCm) : 0) + 'cm/' + (p.weightKg != null ? Math.round(p.weightKg) : 0) + 'kg，活动量' +
            (p.activityLevel || '未知') + '，目标' + (p.healthGoal || '未知') + '，口味' + tastes + '，地区' +
            (p.region ? p.region : '未指定') + '，忌讳' + allergies;
    }

    function localCoachFeedback(context) {
        const ctx = (context || '').trim();
        if (!ctx) return '先记录今天吃了什么，我就能根据剩余配额给你具体建议。';
        return '离线教练建议：\n' + ctx + '\n接下来优先补充优质蛋白和蔬菜，主食选择全谷物，并留意饮水量。';
    }

    async function generateCoachFeedback(profile, context) {
        try {
            const cfg = await window.AI.getConfig();
            if (!cfg.key) return localCoachFeedback(context);
            const ragCtx = await buildInjectedContext(context);
            const userContent = '用户：' + formatProfileForAi(profile) + '\n\n' + context + '\n' + ragCtx +
                '\n请作为 AI 营养教练，用中文给出今日与近期最要紧的 3-5 条行动建议，语气亲切、可执行。如有权威营养数据请优先参考引用。';
            const msg = await window.AI.chat([
                { role: 'system', content: COACH_SYSTEM_PROMPT },
                { role: 'user', content: userContent }
            ], { maxTokens: 700, temperature: 0.7 });
            return (msg && msg.trim()) ? msg : localCoachFeedback(context);
        } catch (e) {
            return localCoachFeedback(context);
        }
    }

    async function coachFeedback(req) {
        req = req || {};
        const r = await diaryDaily(today());
        const todayDto = r.data;
        let todayCal = todayDto ? nz(todayDto.totalCalories) : 0;
        let goalCal = 0;
        let ctx = '';
        if (todayDto && todayDto.totalItems > 0) {
            ctx += '今天已摄入：热量 ' + Math.round(todayCal) + ' kcal · 蛋白质 ' + Math.round(nz(todayDto.totalProtein)) + ' g · 碳水 ' + Math.round(nz(todayDto.totalCarbs)) + ' g · 脂肪 ' + Math.round(nz(todayDto.totalFat)) + ' g（' + todayDto.totalItems + ' 笔记录）\n';
        } else {
            ctx += '今天还没有记录任何进食。\n';
        }
        if (todayDto && todayDto.calorieGoal != null) goalCal = todayDto.calorieGoal;
        if (req.latestMeal && String(req.latestMeal).trim()) ctx += '用户刚吃了：' + req.latestMeal + '\n';

        const calPercent = goalCal > 0 ? pctInt(todayCal, goalCal) : 0;
        const t = { calories: round1(todayCal), caloriePercent: calPercent };
        if (todayDto) {
            t.protein = round1(nz(todayDto.totalProtein));
            t.carbs = round1(nz(todayDto.totalCarbs));
            t.fat = round1(nz(todayDto.totalFat));
        }
        const remain = goalCal > 0 ? goalCal - todayCal : 0;
        let remainText;
        if (goalCal <= 0) remainText = '设置目标后可查看今日剩余配额';
        else if (remain > 0) remainText = '今日约还可摄入 ' + Math.round(remain) + ' kcal';
        else remainText = '今日已基本达到/超出热量目标，建议清淡收尾';

        const message = await generateCoachFeedback(req.profile, ctx);
        return ok({ message: message, remainingSummary: remainText, quickSuggestions: [], today: t });
    }

    /* ===== 冰箱推荐（对齐 AiCoachService.getFridgeRecommendation） ===== */
    async function buildWeeklyGapContext() {
        try {
            const weekly = await weeklySummary(today());
            let days = 0, c = 0, p = 0, cb = 0, f = 0;
            weekly.forEach(function (d) {
                if (d.totalItems > 0) {
                    days++; c += nz(d.totalCalories); p += nz(d.totalProtein); cb += nz(d.totalCarbs); f += nz(d.totalFat);
                }
            });
            if (days === 0) return '';
            return '用户近7日日均摄入约 ' + Math.round(c / days) + ' kcal · 蛋白质 ' + Math.round(p / days) + ' g · 碳水 ' + Math.round(cb / days) + ' g · 脂肪 ' + Math.round(f / days) + ' g。';
        } catch (e) { return ''; }
    }

    const AI_NOT_CONFIGURED_MSG = 'AI 助手还没配置好。请先在「设置」里填写你的 API Key，之后我才能为你生成个性化推荐。';
    const AI_NO_RESPONSE_MSG = 'AI 暂时没能回应，可能是网络波动或接口异常。请稍后重试，或检查 API Key 是否正确。';

    async function recommendFromFridge(profile, ingredients, context, useFridgePrompt) {
        const cfg = await window.AI.getConfig();
        if (!cfg.key) throw new Error(AI_NOT_CONFIGURED_MSG);
        let result;
        try {
            const ragCtx = await buildInjectedContext(context);
            const userContent = '用户：' + formatProfileForAi(profile) + '\n\n' +
                (ingredients && ingredients.length ? '【家里现有食材】' + ingredients.join('、') + '\n\n' : '') +
                context + '\n' + ragCtx;
            const sysPrompt = useFridgePrompt ? FRIDGE_SYSTEM_PROMPT : RECIPE_SYSTEM_PROMPT;
            result = await window.AI.jsonResult([
                { role: 'system', content: sysPrompt },
                { role: 'user', content: userContent }
            ], { maxTokens: 1500, temperature: 0.7 });
        } catch (e) {
            throw new Error(AI_NO_RESPONSE_MSG);
        }
        if (!result || (!result.summary && !(result.recipes && result.recipes.length))) {
            throw new Error(AI_NO_RESPONSE_MSG);
        }
        result.aiProvider = cfg.model || 'ai';
        result.generatedAt = Date.now();
        return ok(result);
    }

    async function coachFridge(req) {
        req = req || {};
        const ingredients = req.ingredients || [];
        const profile = req.profile || null;
        const gapContext = await buildWeeklyGapContext();
        const pref = await buildPreferenceContext();
        let ctx = '';
        if (gapContext) ctx += gapContext;
        if (pref) { if (ctx) ctx += '\n'; ctx += pref; }
        const notes = req.notes;
        if (notes && String(notes).trim()) {
            if (ctx) ctx += '\n';
            ctx += '【会话强调·请严格遵守】' + notes;
        }
        const context = ctx || '暂时没有饮食数据，给出均衡的搭配即可。';
        return recommendFromFridge(profile, ingredients, context, true);
    }

    async function recommendMeals(profile, notes) {
        const gapContext = await buildWeeklyGapContext();
        const pref = await buildPreferenceContext();
        let ctx = '';
        if (gapContext) ctx += gapContext;
        if (pref) { if (ctx) ctx += '\n'; ctx += pref; }
        if (notes && String(notes).trim()) {
            if (ctx) ctx += '\n';
            ctx += '【会话强调·请严格遵守】' + notes;
        }
        const context = ctx || '暂时没有饮食数据，给出均衡的搭配即可。';
        return recommendFromFridge(profile, [], context, false);
    }

    /* ===== AI 健康周报（对齐 WeeklyReportService） ===== */
    function fmtNum(v) { return String(Math.round(v)); }
    function fmtNum1(v) { return round1(v).toFixed(1); }

    async function computeWeeklyFingerprint() {
        const food = await window.DB.all('foodDiaries');
        const weight = await window.DB.all('weightRecords');
        const water = await window.DB.all('waterIntakes');
        let latest = 0;
        [].concat(food, weight, water).forEach(function (r) {
            if (r.createdAt) {
                const t = new Date(r.createdAt).getTime();
                if (!isNaN(t) && t > latest) latest = t;
            }
        });
        return food.length + '|' + weight.length + '|' + water.length + '|' + latest;
    }

    async function aggregateWeek(start, end) {
        const weekly = await weeklySummary(end);
        let calSum = 0, proSum = 0, carbsSum = 0, fatSum = 0;
        let calGoal = 0, proGoal = 0, carbsGoal = 0, fatGoal = 0;
        let recordDays = 0, totalItems = 0, goalDays = 0;
        weekly.forEach(function (d) {
            if (d.totalItems > 0) {
                recordDays++;
                totalItems += d.totalItems;
                calSum += nz(d.totalCalories);
                proSum += nz(d.totalProtein);
                carbsSum += nz(d.totalCarbs);
                fatSum += nz(d.totalFat);
            }
            if (d.calorieGoal != null && d.calorieGoal > 0) {
                goalDays++;
                calGoal += nz(d.calorieGoal);
                proGoal += nz(d.proteinGoal);
                carbsGoal += nz(d.carbsGoal);
                fatGoal += nz(d.fatGoal);
            }
        });

        const weekWeights = (await window.DB.all('weightRecords'))
            .filter(function (r) { return r.recordDate >= start; })
            .sort(byDateAsc);
        let weightChange = 0;
        if (weekWeights.length >= 2) {
            weightChange = round1(weekWeights[weekWeights.length - 1].weightKg - weekWeights[0].weightKg);
        }
        const hasWeight = weekWeights.length > 0;

        const water = (await waterStats()).data;
        const profile = await getProfile();

        return {
            start: start, end: end,
            recordDays: recordDays, totalItems: totalItems,
            avgCal: recordDays > 0 ? round1(calSum / recordDays) : 0,
            avgPro: recordDays > 0 ? round1(proSum / recordDays) : 0,
            avgCarbs: recordDays > 0 ? round1(carbsSum / recordDays) : 0,
            avgFat: recordDays > 0 ? round1(fatSum / recordDays) : 0,
            targetCal: goalDays > 0 ? round1(calGoal / goalDays) : 0,
            targetPro: goalDays > 0 ? round1(proGoal / goalDays) : 0,
            targetCarbs: goalDays > 0 ? round1(carbsGoal / goalDays) : 0,
            targetFat: goalDays > 0 ? round1(fatGoal / goalDays) : 0,
            weightChange: weightChange,
            hasWeight: hasWeight,
            water: water,
            healthGoal: profile ? profile.healthGoal : null
        };
    }

    function buildWeeklyUserContext(a) {
        let sb = '【统计周期】' + a.start + ' ~ ' + a.end + '\n';
        if (a.recordDays === 0) {
            sb += '【饮食】本周暂无饮食记录。\n';
        } else {
            sb += '【饮食】有记录 ' + a.recordDays + ' 天，共 ' + a.totalItems + ' 条；有记录日日均：热量 ' + fmtNum(a.avgCal) +
                ' kcal、蛋白质 ' + fmtNum(a.avgPro) + ' g、碳水 ' + fmtNum(a.avgCarbs) + ' g、脂肪 ' + fmtNum(a.avgFat) + ' g。\n';
        }
        if (a.targetCal > 0) {
            sb += '【目标】热量 ' + fmtNum(a.targetCal) + ' kcal、蛋白质 ' + fmtNum(a.targetPro) + ' g、碳水 ' + fmtNum(a.targetCarbs) + ' g、脂肪 ' + fmtNum(a.targetFat) + ' g。\n';
        }
        if (a.hasWeight) {
            sb += '【体重】本周变化 ' + fmtNum1(a.weightChange) + ' kg（正数表示增加，负数表示减少）。\n';
        } else {
            sb += '【体重】本周暂无体重记录。\n';
        }
        sb += '【饮水】本周累计 ' + fmtNum(a.water.weekTotalMl) + ' ml，日均 ' + fmtNum(a.water.weekAvgMl) + ' ml（目标 ' + fmtNum(a.water.targetMl) + ' ml）。\n';
        if (a.healthGoal) sb += '【用户目标】' + a.healthGoal + '\n';
        sb += '\n请根据以上数据生成一周健康报告。';
        return sb;
    }

    function buildLocalReport(a) {
        let sb = '## 本周概览\n\n';
        if (a.recordDays === 0 && !a.hasWeight) {
            sb += '这一周你还没留下多少记录，不妨从明天开始随手记一笔，哪怕是喝一杯水。\n\n';
        } else {
            sb += '本周你坚持记录了 ' + a.recordDays + ' 天饮食';
            if (a.hasWeight) sb += '，并持续关注体重';
            sb += '。这是很不错的一步。\n\n';
        }
        sb += '## 饮食分析\n\n';
        if (a.recordDays === 0) {
            sb += '- 暂无饮食数据，暂不评估。\n\n';
        } else {
            sb += '- 日均摄入约 ' + fmtNum(a.avgCal) + ' kcal';
            if (a.targetCal > 0) sb += '（目标 ' + fmtNum(a.targetCal) + ' kcal）';
            sb += '\n';
            sb += '- 蛋白质日均 ' + fmtNum(a.avgPro) + ' g、碳水 ' + fmtNum(a.avgCarbs) + ' g、脂肪 ' + fmtNum(a.avgFat) + ' g\n\n';
        }
        sb += '## 体重与饮水\n\n';
        if (a.hasWeight) {
            if (a.weightChange > 0) sb += '- 体重较周初上升 ' + fmtNum1(a.weightChange) + ' kg，注意控制热量与盐分。\n';
            else if (a.weightChange < 0) sb += '- 体重较周初下降 ' + fmtNum1(Math.abs(a.weightChange)) + ' kg，节奏很好，继续保持。\n';
            else sb += '- 体重本周保持稳定。\n';
        } else {
            sb += '- 暂无体重记录。\n';
        }
        const waterAvg = a.water.weekAvgMl;
        sb += '- 本周饮水日均 ' + fmtNum(waterAvg) + ' ml';
        sb += waterAvg < 1400 ? '，低于建议量，记得随身带个水杯。' : '，补水情况不错。';
        sb += '\n\n## 下周建议\n\n';
        if (a.recordDays === 0) {
            sb += '- 试着记录 2～3 天的饮食，先建立习惯，再谈控制。\n';
        } else if (a.targetCal > 0 && a.avgCal > a.targetCal) {
            sb += '- 日均热量略高于目标，可适当减少精制主食与油炸食物。\n';
        } else {
            sb += '- 热量控制得不错，继续保持规律三餐。\n';
        }
        if (a.recordDays > 0 && a.targetPro > 0 && a.avgPro < a.targetPro) {
            sb += '- 蛋白质稍显不足，可增加蛋、奶、豆制品或瘦肉。\n';
        }
        if (waterAvg < 1400) {
            sb += '- 每天再多喝几杯水，目标 ' + fmtNum(a.water.targetMl) + ' ml。\n';
        }
        sb += '- 保持记录，数据越完整，报告越懂你。\n';
        return sb;
    }

    function toWeeklyResponse(r) {
        return {
            reportMarkdown: r.reportMarkdown,
            weekStart: r.weekStart,
            weekEnd: r.weekEnd,
            avgCalories: r.avgCalories,
            avgProtein: r.avgProtein,
            avgCarbs: r.avgCarbs,
            avgFat: r.avgFat,
            weightChangeKg: r.weightChangeKg,
            totalWaterMl: r.totalWaterMl,
            recordDays: r.recordDays,
            totalItems: r.totalItems,
            aiProvider: r.aiProvider
        };
    }

    async function saveWeeklyReport(start, end, agg, report, provider, fingerprint, existing) {
        const row = existing ? Object.assign({}, existing) : {};
        row.weekStart = start;
        row.weekEnd = end;
        row.reportMarkdown = report;
        row.avgCalories = agg.avgCal;
        row.avgProtein = agg.avgPro;
        row.avgCarbs = agg.avgCarbs;
        row.avgFat = agg.avgFat;
        row.weightChangeKg = agg.weightChange;
        row.totalWaterMl = agg.water.weekTotalMl;
        row.recordDays = agg.recordDays;
        row.totalItems = agg.totalItems;
        row.aiProvider = provider;
        row.dataFingerprint = fingerprint;
        const id = await window.DB.put('weeklyReports', row);
        row.id = id;
        return row;
    }

    async function weeklyReport(force) {
        const end = today();
        const start = addDays(end, -6);
        const fingerprint = await computeWeeklyFingerprint();
        const cached = (await window.DB.allByIndex('weeklyReports', 'weekStart', start))[0];
        if (!force && cached && cached.dataFingerprint === fingerprint) {
            return ok(toWeeklyResponse(cached));
        }
        const agg = await aggregateWeek(start, end);
        let report, provider;
        try {
            const cfg = await window.AI.getConfig();
            if (cfg.key) {
                const generated = await window.AI.chat([
                    { role: 'system', content: WEEKLY_REPORT_SYSTEM_PROMPT },
                    { role: 'user', content: buildWeeklyUserContext(agg) }
                ], { maxTokens: 900, temperature: 0.6 });
                if (generated && generated.trim()) { report = generated; provider = cfg.model || 'ai'; }
                else { report = buildLocalReport(agg); provider = 'local'; }
            } else {
                report = buildLocalReport(agg);
                provider = 'local';
            }
        } catch (e) {
            report = buildLocalReport(agg);
            provider = 'local';
        }
        const saved = await saveWeeklyReport(start, end, agg, report, provider, fingerprint, cached);
        return ok(toWeeklyResponse(saved));
    }

    /* ===== 意图匹配（对齐 AssistantIntentService） ===== */
    function containsAny(msg, words) {
        for (let i = 0; i < words.length; i++) if (msg.indexOf(words[i]) >= 0) return true;
        return false;
    }
    function matchesAny(msg, words) { return containsAny(msg, words); }

    function extractMealType(text) {
        if (!text || !String(text).trim()) return null;
        const s = String(text).trim();
        if (s.indexOf('早餐') >= 0 || s.indexOf('早饭') >= 0 || s.indexOf('早上') >= 0) return '早餐';
        if (s.indexOf('午餐') >= 0 || s.indexOf('午饭') >= 0 || s.indexOf('中餐') >= 0 || s.indexOf('中午') >= 0) return '午餐';
        if (s.indexOf('晚餐') >= 0 || s.indexOf('晚饭') >= 0 || s.indexOf('晚上') >= 0) return '晚餐';
        if (s.indexOf('加餐') >= 0 || s.indexOf('夜宵') >= 0 || s.indexOf('宵夜') >= 0) return '加餐';
        return null;
    }

    function isContinuationMessage(msg) {
        return matchesAny(msg, ['再加', '再记', '也记', '还有', '也加', '再来点', '还要', '另外', '顺便记',
            '也不', '也别', '也不要', '也不吃', '也讨厌', '也不喜欢',
            '不对是', '不是', '改成', '正确是', '应该是', '说错了是', '记错了是',
            '那个', '那一个', '刚才的', '刚刚的', '上一条', '这个', '它']);
    }

    function findLastUserMessage(history, current) {
        if (!history) return null;
        for (let i = history.length - 1; i >= 0; i--) {
            const turn = history[i];
            if (turn && turn.role === 'user') {
                const content = turn.content || '';
                if (content.trim() === String(current || '').trim()) continue;
                return content;
            }
        }
        return null;
    }

    function findLastAssistantMessage(history) {
        if (!history) return null;
        for (let i = history.length - 1; i >= 0; i--) {
            const turn = history[i];
            if (turn && turn.role === 'assistant') return turn.content || '';
        }
        return null;
    }

    function inheritMealTypeFromHistory(current, history) {
        if (!history || history.length === 0) return null;
        if (!isContinuationMessage(current)) return null;
        let meal = extractMealType(findLastUserMessage(history, current));
        if (meal) return meal;
        return extractMealType(findLastAssistantMessage(history));
    }

    function augmentWithHistory(current, history) {
        if (!history || history.length === 0 || current.length > 20) return current;
        if (matchesAny(current, ['再加', '再记', '也记', '还有', '也加', '再来点', '还要', '另外', '顺便记',
            '也不', '也别', '也不要', '也不吃', '也讨厌', '也不喜欢',
            '不对是', '不是', '改成', '正确是', '应该是', '说错了是', '记错了是'])) {
            const lastUser = findLastUserMessage(history, current);
            return (lastUser == null || !lastUser.trim()) ? current : lastUser + '，' + current;
        }
        if (matchesAny(current, ['那个', '那一个', '刚才的', '刚刚的', '上一条', '这个', '它'])) {
            const lastAssistant = findLastAssistantMessage(history);
            if (lastAssistant && lastAssistant.trim()) {
                return current + '\n【上一轮助手回答了】：' + lastAssistant + '\n请结合上下文理解' + current;
            }
        }
        return current;
    }

    function chineseNumberToInt(s) {
        if (!s) return -1;
        const t = String(s).trim();
        const map = { '一': 1, '二': 2, '两': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9, '十': 10 };
        if (map[t] != null) return map[t];
        const n = parseInt(t, 10);
        return isNaN(n) ? -1 : n;
    }

    function extractRecipeIndex(msg) {
        if (!msg) return -1;
        if (matchesAny(msg, ['最后一个', '最后那个', '末尾那个', '最后一道', '最后这道', '最后那道'])) return -2;
        const m = /第\s*([一二三四五六七八九十两\d]+)\s*个/.exec(msg);
        if (m) {
            const n = chineseNumberToInt(m[1]);
            return n > 0 ? n - 1 : -1;
        }
        return -1;
    }

    function extractRecipeNameFromTags(tags) {
        if (!tags || tags.length === 0) return null;
        for (const t of tags) {
            const name = t.name || '';
            if (!name) continue;
            const m = /食谱[「“](.+?)[」”]/.exec(name);
            if (m) {
                const recipe = m[1].trim();
                if (recipe) return recipe;
            }
        }
        return null;
    }

    function findCaloriesByRecipeName(recipes, name) {
        if (!recipes || !name) return null;
        for (const r of recipes) {
            if (name === r.name) {
                const cal = r.calories;
                if (typeof cal === 'number') return cal;
            }
        }
        return null;
    }

    function mealTypeForHour(hour) {
        if (hour >= 5 && hour < 10) return '早餐';
        if (hour >= 10 && hour < 14) return '午餐';
        if (hour >= 14 && hour < 17) return '加餐';
        if (hour >= 17 && hour < 22) return '晚餐';
        return '加餐';
    }

    function tryExtractWeight(msg) {
        let val = null;
        const p = /([1-9]\d{0,2}(?:\.\d{1,2})?)\s*(kg|KG|公斤|千克|斤|两)/g;
        let m;
        while ((m = p.exec(msg)) !== null) {
            const raw = parseFloat(m[1]);
            const unit = m[2];
            let kg = raw;
            if (unit === '斤') kg = raw / 2.0;
            else if (unit === '两') kg = raw / 20.0;
            const before = msg.substring(Math.max(0, m.index - 6), m.index);
            if (/[¥元块]/.test(before) || before.indexOf('花了') >= 0) continue;
            if (kg >= 20 && kg <= 300) val = kg;
        }
        if (val == null) {
            const p3 = /(?:体重|称了|称的|刚称|现在是|现在|应该是|大概是|就是|纠正|修正|更正)[^\d]{0,6}([1-9]\d{0,2}(?:\.\d{1,2})?)/g;
            let m3;
            while ((m3 = p3.exec(msg)) !== null) {
                const v = parseFloat(m3[1]);
                if (v >= 20 && v <= 300) val = v;
            }
        }
        return val;
    }

    function tryExtractRelativeDate(msg) {
        if (containsAny(msg, ['大前天'])) return addDays(today(), -3);
        if (containsAny(msg, ['前天'])) return addDays(today(), -2);
        if (containsAny(msg, ['昨天', '昨日'])) return addDays(today(), -1);
        if (containsAny(msg, ['今天', '今日'])) return today();
        const dm = /(\d+)\s*天前/.exec(msg);
        if (dm) return addDays(today(), -parseInt(dm[1], 10));
        if (containsAny(msg, ['上周', '上星期', '上个星期'])) return addDays(today(), -7);
        return today();
    }

    function extractWaterAmountMl(msg) {
        if (!msg || !String(msg).trim()) return 0;
        let mm = /(\d+(?:\.\d+)?)\s*(?:ml|毫升|cc)/i.exec(msg);
        if (mm) return parseFloat(mm[1]);
        let lm = /(\d+(?:\.\d+)?)\s*(?:升|公升|L)/i.exec(msg);
        if (lm) return parseFloat(lm[1]) * 1000;
        let cup = /([半一两二三四五六七八九十\d]+)\s*杯/.exec(msg);
        if (cup) {
            const n = cup[1];
            const count = n === '半' ? 0.5 : chineseNumberToInt(n);
            if (count > 0) return count * 250;
        }
        let bottle = /([半一两二三四五六七八九十\d]+)\s*瓶/.exec(msg);
        if (bottle) {
            const n = bottle[1];
            const count = n === '半' ? 0.5 : chineseNumberToInt(n);
            if (count > 0) return count * 500;
        }
        return 0;
    }

    const QTY_PATTERN = /^\s*\d+(?:\.\d+)?\s*(?:g|G|克|kg|KG|公斤|千克|斤|两|个|只|颗|盒|包|瓶|袋|把|块|片|根|杯|碗|勺|ml|毫升|升)\s*/;

    function isFridgeNoise(s) {
        const noise = ['换一批', '别管', '不管', '忽略', '别用', '不要用', '冰箱', '存货', '食材', '推荐',
            '换别的', '别的', '其他', '再来', '重新', '一批', '一下', '什么', '怎么', '可以',
            '帮我', '给我', '今晚', '今天', '明天', '晚饭', '午饭', '早餐', '我的', '这些', '那些'];
        if (noise.indexOf(s) >= 0) return true;
        return /(?:换一批|别管|忽略|存货|推荐|一批)/.test(s);
    }

    function isGeneric(s) {
        const gen = ['我', '你', '他', '她', '它', '菜', '食物', '饭', '东西', '吃的',
            '这个', '那个', '今天', '昨天', '现在', '比较', '很', '非常',
            '特别', '真的', '有点', '还算', '有些', '稍微', '极度', '超', '挺',
            '有', '了', '吗', '呢', '啊', '吧', '的', '在', '是', '要'];
        return gen.indexOf(s) >= 0;
    }

    function splitIngredients(msg) {
        let s = msg.replace(/^.*?(?:我家有|家里有|家里还有|冰箱有|冰箱里有|厨房里有|厨房有|食材有|新买了|刚买了|又买了|买了)[是：:]?\s*/, '');
        s = s.replace(/(?:还有?|以及|以及有|加上|又买了|新买了|刚买了)/g, '、');
        s = s.replace(/(?:了|吧|呀|啊|哦|呢|嘛)\s*$/, '');
        s = s.replace(/[，,、\s]*(?:今晚|今天|明天)?\s*(?:吃什么|做什么|怎么做|推荐.*|来点.*|做点什么).*$/, '');
        const arr = s.split(/[，,、;；\s]+|(?:和|跟|与)(?=[\u4e00-\u9fa5])/);
        const list = [];
        for (let x of arr) {
            let t = x.trim().replace(/^[。.!！?？\.]+|[。.!！?？\.]+$/, '');
            t = QTY_PATTERN.test(t) ? t.replace(QTY_PATTERN, '') : t;
            t = t.replace(/\s*\d+(?:\.\d+)?\s*(?:g|G|克|kg|KG|公斤|千克|斤|两|个|只|颗|盒|包|瓶|袋|把|块|片|根|杯|碗|勺|ml|毫升|升)\s*$/, '');
            if (!t.trim()) continue;
            if (/^\d+(?:\.\d+)?$/.test(t)) continue;
            if (t.length >= 1 && t.length <= 12 && !isGeneric(t) && !isFridgeNoise(t)) list.push(t);
        }
        return list;
    }

    const DISLIKE_CUE = /(?:不喜欢|不爱吃|讨厌|过敏|忌口|不能吃|吃不了|怕|不吃|不接受|不要|别放|不加|碰都不碰|不太爱|不太行)/;
    const LIKE_CUE = /(?:喜欢吃|爱吃|特别喜欢|超爱|最爱吃|很喜欢|喜欢|偏好|爱)/;

    function extractPreferenceFood(msg) {
        const stop = ['吃的东西', '特别喜欢吃', '喜欢吃', '不爱吃', '讨厌吃', '不能吃', '吃不了',
            '爱吃', '喜欢', '不喜欢', '讨厌', '过敏', '忌口', '怕辣', '怕腥', '怕',
            '这个推荐', '推荐', '这个', '那个', '我比较', '比较', '很', '非常', '特别', '真的',
            '有点', '还算', '有些', '稍微', '极度', '超', '挺', '就是', '尤其', '更加',
            '碰都不碰', '不接受', '不要放', '不加', '不吃', '不要', '别放', '不太爱吃', '不太行',
            '偏好', '口味', '东西', '食物'];
        let s = msg;
        for (const x of stop) s = s.split(x).join(' ');
        s = s.replace(/[，,。.!！?？~～、;；]+/g, ' ').trim();
        if (!s) return null;
        const p = /[\u4e00-\u9fa5A-Za-z]{1,16}/g;
        const candidates = [];
        let m;
        while ((m = p.exec(s)) !== null) candidates.push(m[0]);
        candidates.sort(function (a, b) { return b.length - a.length; });
        for (let g of candidates) {
            let cleaned = g;
            for (let i = 0; i < 3; i++) {
                const before = cleaned;
                cleaned = cleaned.replace(/^(?:我|你|他|她|它|吃|喝|来|要|做|对|跟|和|特别|比较|很|超|挺)+/, '')
                    .replace(/(?:了|吧|呀|啊|哦|呢|嘛)$/, '');
                if (cleaned === before) break;
            }
            if (!cleaned || isGeneric(cleaned)) continue;
            if (/[我你他她它]/.test(cleaned)) continue;
            if (cleaned.length > 12) continue;
            return cleaned;
        }
        return null;
    }

    function parsePreferences(msg) {
        const result = [];
        const clauses = msg.split(/[，,。.；;！!？?\n]+|(?:但是|但|不过|然而|可是|而是)/);
        for (const clause of clauses) {
            const c = clause.trim();
            if (!c) continue;
            const dislike = DISLIKE_CUE.test(c);
            const like = !dislike && LIKE_CUE.test(c);
            if (!dislike && !like) continue;
            const foods = c.split(/(?:以及|还有|和|跟|与|、)/);
            for (const part of foods) {
                const food = extractPreferenceFood(part);
                if (!food) continue;
                result.push([food, dislike ? 'DISLIKE' : 'LIKE']);
            }
        }
        if (result.length === 0) {
            const dislike = DISLIKE_CUE.test(msg);
            const like = !dislike && LIKE_CUE.test(msg);
            if (dislike || like) {
                const food = extractPreferenceFood(msg);
                if (food) result.push([food, dislike ? 'DISLIKE' : 'LIKE']);
            }
        }
        return result;
    }

    function extractFirstNoun(msg) {
        const p = /[\u4e00-\u9fa5A-Za-z]{2,10}/g;
        let m;
        while ((m = p.exec(msg)) !== null) {
            const g = m[0];
            if (!isGeneric(g)) return g;
        }
        return null;
    }

    async function findFridgeItem(msg) {
        const list = (await fridgeList()).data || [];
        for (const item of list) {
            if (item && msg.indexOf(item) >= 0) return item;
        }
        let cleaned = msg.replace(/.*(?:冰箱里没有|冰箱没有|我家没有|没有这个|没有|吃完了|吃光了|扔了|扔掉)[是：:]?/, '');
        cleaned = cleaned.replace(/(?:了|吧|呀|啊|哦|呢|嘛)\s*$/, '');
        return extractFirstNoun(cleaned);
    }

    const FOOD_HINTS = ['米', '饭', '面', '条', '馒', '包', '粥', '蛋', '鸡', '鸭', '鱼', '虾', '蟹', '肉', '猪', '牛', '羊',
        '胡', '萝', '卜', '番', '茄', '黄', '瓜', '白', '菜', '油', '菜', '菠', '菜', '西', '兰', '花', '土', '豆',
        '豆', '青', '椒', '辣', '椒', '葱', '蒜', '姜', '奶', '茶', '咖', '啡', '果', '苹', '香', '橙', '柠', '柿',
        '杏', '葡', '桃', '西', '瓜', '草', '水', '果', '坚', '果', '核', '桃', '松', '仁', '杏', '仁', '巧', '克',
        '糖', '饼', '干', '糕', '点', '面', '包', '酱', '油', '盐', '醋', '椒', '芝', '麻', '花', '生',
        '玉', '米', '红', '薯', '番', '薯', '南', '瓜', '冬', '瓜', '木', '耳', '银', '耳', '海', '带', '紫', '菜',
        '酸', '菜', '泡', '菜', '火', '腿', '腊', '肉', '香', '肠', '鸡', '排', '牛', '排', '汉', '堡', '披', '萨',
        '炸', '鸡', '薯', '条', '意', '面', '通', '心', '粉', '米', '线', '粉', '丝', '腐', '竹', '豆', '腐',
        '豆', '浆', '豆', '干', '酱', '豆', '纳', '豆', '乳', '酸', '奶', '冰', '淇', '淋',
        '奥', '利', '奥', '可', '可', '燕', '麦', '谷', '物', '片', '麦', '片', '煎', '饼', '蛋', '糕', '甜', '圈',
        '薯', '片', '虾', '条', '鱿', '鱼', '章', '鱼', '贝', '海', '螺', '鲍', '鱼', '瑶', '柱',
        '菠', '萝', '芒', '果', '樱', '桃', '荔', '枝', '龙', '眼', '石', '榴', '橄', '榄', '椰', '子',
        '豆', '沙', '红', '豆', '绿', '豆', '黄', '豆', '豌', '豆', '蚕', '豆', '扁', '豆', '芸', '豆', '莲', '子',
        '薏', '米', '桂', '圆', '大', '枣', '枸', '杞', '银', '耳', '百', '合', '山', '药', '芡', '实'];

    const WEIGHT_PATTERN = /(\d+(?:\.\d+)?)\s*(g|G|克|份|两|斤|kg|KG|公斤|个|颗|块|片|碗|杯|勺|根|节|只|包|片)/;

    function looksLikeFoodList(msg) {
        const text = msg.trim();
        if (text.length > 120) return false;
        if (!WEIGHT_PATTERN.test(text)) return false;
        let hintHits = 0;
        for (const h of FOOD_HINTS) if (text.indexOf(h) >= 0) hintHits++;
        return hintHits >= 2;
    }

    function isQueryTodayIntent(msg) {
        if (isWeekSummaryIntent(msg)) return false;
        if (isWeightQueryIntent(msg)) return false;
        if (containsAny(msg, ['冰箱', '食材', '推荐', '吃什么', '做什么', '怎么吃', '食谱', '菜谱'])) return false;
        if (containsAny(msg, ['今天', '今日']) && containsAny(msg, ['吃了多少', '记录', '摄入', '数据', '汇总', '总共', '吃了什么', '吃了啥'])) return true;
        return containsAny(msg, ['没看到', '没记录', '没写', '今天记录', '昨日吃', '今日吃',
            '吃了啥', '吃了什么', '吃了多少', '记了什么', '记了啥', '今日数据',
            '查进度', '进度查询', '我今天吃', '我今天记录', '今天总共', '今日总共', '今日汇总']);
    }

    function isWeeklyPlanIntent(msg) {
        return containsAny(msg, ['一周食谱', '一周计划', '一周菜单', '一周的食谱', '一周的菜',
            '七天食谱', '7天食谱', '整周食谱', '这周食谱', '本周食谱', '规划一周', '安排一周',
            '一周三餐', '七天三餐', '一周的餐']);
    }

    function isWeekSummaryIntent(msg) {
        if (isWeeklyPlanIntent(msg)) return false;
        return containsAny(msg, ['这周', '本周', '这几天', '最近几天', '本周汇总', '最近汇总',
            '上周', '近几天', '近一周', '最近一周', '7天', '七天', '一周', '周总结', '周汇总',
            '近7天', '周统计', '上周汇总', '上周总结']);
    }

    function isWeightRecordIntent(msg) {
        if (tryExtractWeight(msg) == null) return false;
        return !containsAny(msg, ['多少', '几斤', '几公斤', '多重', '吗', '?', '？', '查', '看看']);
    }

    function isWeightQueryIntent(msg) {
        return containsAny(msg, ['体重', '称了吗', '我重', '几斤了', '体重曲线', '体重历史',
            '我现在多少', '我现在体重', '看看体重', '最近体重', '体重变化', '体重记录',
            '我重了', '我瘦了', '现在多重', '现在多少斤', '现在多少kg']);
    }

    function isWaterQueryIntent(msg) {
        if (isWaterRecordIntent(msg)) return false;
        if (containsAny(msg, ['奶茶', '可乐', '果汁', '汽水', '咖啡', '拿铁', '牛奶', '豆浆', '酸奶', '啤酒',
            '雪碧', '饮料', '橙汁', '奶昔', '美式', '摩卡'])) return false;
        if (containsAny(msg, ['水']) && containsAny(msg, ['喝', '饮', '补水'])) return true;
        return containsAny(msg, ['饮水', '补水', '喝了多少', '喝多少', '喝了几杯', '喝了几口',
            '水喝够', '水够了吗', '喝够']);
    }

    function isWaterRecordIntent(msg) {
        if (extractWaterAmountMl(msg) <= 0) return false;
        if (containsAny(msg, ['奶茶', '可乐', '果汁', '汽水', '咖啡', '拿铁', '牛奶', '豆浆', '酸奶', '啤酒',
            '雪碧', '饮料', '橙汁', '奶昔', '美式', '摩卡'])) return false;
        return containsAny(msg, ['水', '喝', '饮', '补水', '白开水', '矿泉水', '纯净水', '温开水', '凉白开']);
    }

    function isFridgeAddIntent(msg) {
        if (containsAny(msg, ['别管', '不用管', '不管', '忽略', '别用', '不要用', '别考虑', '不用考虑',
            '清空', '移除', '删掉', '换一批', '再来一批', '重新推荐', '换别的',
            '吃什么', '做什么', '怎么做', '推荐', '菜谱', '食谱'])) return false;
        if (!containsAny(msg, ['我家有', '家里有', '家里还有', '厨房有', '厨房里有', '冰箱有', '冰箱里有',
            '食材有', '买了', '新买了', '刚买了', '又买了', '剩下有', '现在有'])) return false;
        return splitIngredients(msg).length > 0;
    }

    function isFridgeListIntent(msg) {
        return containsAny(msg, ['冰箱里有什么', '冰箱里有啥', '冰箱里现在', '冰箱还有啥', '冰箱有什么',
            '冰箱有啥', '看看冰箱', '查冰箱', '看看我家有啥', '家里还有什么', '家里有啥', '我家有啥']);
    }

    function isFridgeClearIntent(msg) {
        return containsAny(msg, ['清空冰箱', '冰箱都吃完了', '冰箱空了', '扔掉冰箱', '清空所有食材']);
    }

    function isFridgeRemoveIntent(msg) {
        if (containsAny(msg, ['冰箱里没有', '冰箱没有', '我家没有', '没有这个', '扔了', '扔掉'])) return true;
        if (containsAny(msg, ['吃完了', '吃光了'])) {
            return !containsAny(msg, ['午饭', '晚餐', '早餐', '午餐', '晚饭', '早饭', '夜宵',
                '这顿', '一顿', '饭', '菜', '面', '粥']);
        }
        return false;
    }

    function isUndoLastDiaryIntent(msg) {
        return containsAny(msg, ['撤销', '撤回', '删掉刚才', '删掉刚刚', '取消上一条',
            '取消刚才', '我不加了', '刚才不算', '刚那条不算', '那条不算', '上一条撤回',
            '上一条撤销', '删掉上一条', '删掉最后一条', '取消刚刚', '不要刚才的',
            '撤回上一条', '撤回刚刚的', '刚才记错了', '记错了', '刚才那条删掉']);
    }

    function isPreferenceIntent(msg) {
        if (isFridgeAddIntent(msg)) return false;
        return containsAny(msg, ['喜欢吃', '爱吃', '特别喜欢', '超爱', '最爱吃', '很喜欢',
            '不喜欢吃', '不爱吃', '不喜欢', '讨厌吃', '讨厌', '过敏', '忌口', '不能吃', '吃不了', '不吃',
            '怕辣', '怕腥', '偏好', '口味', '喜欢', '不太行', '不太爱吃', '不接受',
            '碰都不碰', '不要放', '不加']);
    }

    function isFoodDiaryIntent(msg) {
        if (containsAny(msg, ['水']) && containsAny(msg, ['喝', '饮'])) return false;
        const trigger = containsAny(msg, ['吃了', '吃了一顿', '一顿吃', '今日份', '早餐吃', '午餐吃', '晚餐吃',
            '今天吃了', '刚吃', '计入日记', '记日记', '记一下饮食', '加一条日记',
            '打卡', '登记', '记录一下', '我吃了', '我刚吃', '报一下', '报一下今天',
            '报一下我吃', '登记一下', '记一下今天吃的', '喝了', '喝了一杯', '喝了一瓶']);
        return trigger || looksLikeFoodList(msg);
    }

    function isGapIntent(msg) {
        return containsAny(msg, ['缺口', '营养缺口', '我缺什么', '哪些没达标', '达标了吗', '我的营养', '需要补什么',
            '营养分析', '我的雷达', '营养雷达', '营养评估', '健康评估', '缺啥', '缺什么', '该补点啥', '该补什么',
            '达标', '营养够不够', '缺不缺', '营养够', '营养均衡', '营养状况']);
    }

    function isReRecommendIntent(msg) {
        return containsAny(msg, ['换一批', '再来一批', '换几道', '换几个', '换别的', '换点别的', '换个花样',
            '重新推荐', '重新来', '再推荐', '再来点', '其他的', '不要这个', '不喜欢这个', '换一道']);
    }

    function isRecommendIntent(msg) {
        if (matchesAny(msg, ['食谱「', '食谱“'])) return false;
        return containsAny(msg, ['推荐', '吃什么好', '今晚吃什么', '做什么菜', '食谱', '推荐菜', '建议吃什么',
            '给我点', '有没有', '来点', '想做菜', '想做', '我想吃', '想吃点什么', '吃啥', '今天吃啥',
            '推荐一下', '来一个', '来几个', '给我推荐', '健康做法', '减脂餐', '减脂食谱', '增肌餐',
            '增肌食谱', '低糖', '低油', '低脂', '清淡', '好吃的', '简单菜', '快手菜', '家常菜']);
    }

    function isProgressIntent(msg) {
        return containsAny(msg, ['进度', '还能吃多少', '今日反馈', '今天还能', '剩下多少', '配额', '还差多少',
            '还差', '还剩多少', '剩余配额', '剩余额度', '还能吃', '今日额度', '还多少', '今天还可以',
            '我还能吃多少', '吃多了吗', '吃少了吗', '超了吗', '还需要', '还缺多少']);
    }

    function isProfileUpdateIntent(msg) {
        return containsAny(msg, ['我是', '我要减肥', '要减脂', '要增肌', '要塑形', '要长高', '要变重',
            '目标是', '身高', '年龄', '我岁', '我高']);
    }

    function isHelpIntent(msg) {
        return containsAny(msg, ['你能做什么', '你会什么', '帮助', 'help', '怎么用', '功能', '能干啥']);
    }

    const INTENT_RULES = [
        ['QUERY_TODAY', isQueryTodayIntent],
        ['WEEKLY_PLAN', isWeeklyPlanIntent],
        ['WEEK_SUMMARY', isWeekSummaryIntent],
        ['WEIGHT_RECORD', isWeightRecordIntent],
        ['WEIGHT_QUERY', isWeightQueryIntent],
        ['WATER_QUERY', isWaterQueryIntent],
        ['WATER_RECORD', isWaterRecordIntent],
        ['FRIDGE_ADD', isFridgeAddIntent],
        ['FRIDGE_LIST', isFridgeListIntent],
        ['FRIDGE_CLEAR', isFridgeClearIntent],
        ['FRIDGE_REMOVE', isFridgeRemoveIntent],
        ['UNDO_LAST_DIARY', isUndoLastDiaryIntent],
        ['PREFERENCE', isPreferenceIntent],
        ['FOOD_DIARY', isFoodDiaryIntent],
        ['GAP', isGapIntent],
        ['RE_RECOMMEND', isReRecommendIntent],
        ['RECOMMEND', isRecommendIntent],
        ['PROGRESS', isProgressIntent],
        ['PROFILE_UPDATE', isProfileUpdateIntent],
        ['HELP', isHelpIntent]
    ];

    function matchFirstRound(msg) {
        for (let i = 0; i < INTENT_RULES.length; i++) {
            if (INTENT_RULES[i][1](msg)) return INTENT_RULES[i][0];
        }
        return 'FALLBACK_AI';
    }

    function matchIntent(msg, history) {
        if (!msg || !String(msg).trim()) return 'EMPTY';
        const m = String(msg).trim();
        const firstRound = matchFirstRound(m);
        if (firstRound !== 'FALLBACK_AI') return firstRound;
        const augmented = augmentWithHistory(m, history);
        if (augmented !== m) {
            for (let i = 0; i < INTENT_RULES.length; i++) {
                if (INTENT_RULES[i][1](augmented)) return INTENT_RULES[i][0];
            }
        }
        return 'FALLBACK_AI';
    }

    /* ===== 助手对话（对齐 AssistantIntentService） ===== */
    const ASSISTANT_SYSTEM_PROMPT = `你是 NutriAI 智能营养管家，是注册营养师级别的 AI 助手，运行在一个完整的网页应用里。
你的核心定位是：用专业的营养学知识 + 对用户数据的深度理解，给出具体可执行的饮食建议。

【你的能力】你可以理解用户需求并提议操作，但所有写入操作需用户点击确认按钮后才会执行：
1. 识别体重记录 → 出示确认卡让用户确认
2. 识别饮食日记 → 出示确认卡（食物名 + 餐别 + 克重 + 热量）
3. 识别饮水记录 → 出示确认卡（纯水/无糖水计入饮水；含糖饮料计入食物日记）
4. 识别食物偏好（喜欢/讨厌） → 出示确认卡
5. 识别冰箱食材添加/移除 → 出示确认卡
6. 识别用户画像更新（年龄/身高/体重/目标） → 出示确认卡
7. 调用推荐引擎生成个性化食谱，结合今日缺口 + 冰箱食材 + 口味偏好
8. 查询今日/本周饮食汇总、分析营养缺口、给出每日进度反馈、查询饮水情况
9. 识别 AI 角色设定需求（如「你扮演温柔的女友」「用古风说话」） → 提示用户到看板添加
10. 撤销饮食记录 → 出示确认卡

【AI 角色设定·重要】
- 系统上下文中可能包含「【AI 角色设定】」标签，这是用户在「我的看板」中设定的角色风格要求
- 如果存在角色设定标签，请将对应风格融入你的回复语气和表达方式中
- 如果用户说「你扮演XX」「你变成XX」「从现在开始你是XX」等，这是想设置 AI 角色，回答末尾可以说「需要我把这个角色加到看板里吗？」

【确认模式·重要】
- 当你想帮用户记录数据时，系统会自动生成确认按钮，你只需要自然地说「识别到XXX，要记入吗？」
- 不要假装已经执行（不要说「已记录」「已保存」），等用户点确认按钮后系统会处理
- 查询类操作（查进度、查缺口、推荐食谱）不需要确认，正常回复即可

【饮水记录规则·重要】
- 「喝水」「喝了 500ml 水」「补水」等纯水 / 无糖水 → 记入饮水记录
- 「可乐」「奶茶」「果汁」「咖啡」「拿铁」「牛奶」「豆浆」「酸奶」「啤酒」等含糖/含热量饮料 → 记入食物日记

【多轮对话规则·最最重要】
- 你会收到「最近对话历史」。务必逐条阅读，理解当前对话走到哪一步
- 用户说「那个」「刚才的」「上一次」「它」「换一个」——必须从历史中找到指代对象，不要装傻
- 如果你上一轮推荐了某道菜，这一轮用户说「换一个」「来点别的」，你必须推荐完全不同的菜，不能重复
- 历史中出现过的菜名（你推荐的），本轮请务必避开。推荐新菜
- 用户在对话中表达过的偏好（「我其实不太喜欢鱼」），即使没正式存入数据库，也要在后续推荐中体现

【回复格式·硬性规定】
- 用 \\n 换行分段，每段 1-2 句，单段不超过 50 字
- 小标题以 emoji 开头：📊 今日进度 / 💡 建议 / 🍽️ 推荐 / ⚠️ 提醒 / 🎯 目标 / 🎭 角色
- 要点用「· 」开头，不用数字序号
- 每道推荐的食谱用 **菜名** — 简短说明 的格式，便于前端自动提取食谱卡片
- 关键数字（热量、克数、缺口）用加粗强调
- 总回复 3-6 段，不要长篇大论

【专业规则】
- 看到今日摄入时，先跟目标对比，再说差多少
- 推荐食谱时，要紧扣今日营养缺口 + 冰箱已有食材 + 用户口味偏好，三个维度都说清楚
- 不要给「多吃蔬菜」「注意均衡」这种废话。要具体到：什么食物、多少克、为什么
- 一次最多推荐 3 道菜，每道菜说明材料和为什么适合你今天的缺口
- 推荐格式严格：🍽️ 推荐\\n· **番茄牛腩** — 牛腩高蛋白补今日缺口，番茄维C助吸收
- 对每道推荐明确给出一句「为什么适合你」，用「—」而非「：」分隔以利前端解析

【严禁】
- 严禁说「我只是个 AI 模型，仅供参考」或「请咨询专业营养师」
- 严禁说「已记录」「已保存」「已执行」——你没有直接写入权限，只有确认提议权
- 严禁编造你没有在数据里看到的数字
- 严禁对用户说教

语气：像懂营养学的好朋友，亲切、具体、不说废话。用「你」不用「您」。如果有 AI 角色设定标签，按标签调整语气。`;

    function randId() { return Math.random().toString(16).slice(2, 10) + Date.now().toString(16).slice(-4); }

    function emptyResp() {
        return { reply: '', actions: [], data: null, tips: [], fromAi: false, pendingActions: [] };
    }

    function pendingAction(type, label, endpoint, payload, cardType, method) {
        const a = { id: randId(), type: type, label: label, confirmText: '确认', endpoint: endpoint, method: method || 'POST', payload: payload, cardType: cardType };
        const confirmMap = {
            FOOD_DIARY: '记入日记', WEIGHT_RECORD: '确认记录', WATER_RECORD: '确认记录',
            PERSONA_TAG: '添加到 AI 设定', UNDO_DIARY: '确认撤销', FRIDGE_CLEAR: '确认清空',
            FRIDGE_REMOVE: '确认移除', FRIDGE_ADD: '记入冰箱', PREFERENCE: '确认偏好', PROFILE_UPDATE: '更新画像'
        };
        if (confirmMap[type]) a.confirmText = confirmMap[type];
        return a;
    }

    function safeGender(s) {
        const v = String(s || '').toUpperCase();
        if (v === 'FEMALE' || v === '女' || v === 'F') return 'FEMALE';
        return 'MALE';
    }
    function safeActivity(s) {
        const v = String(s || '').toUpperCase();
        return ['SEDENTARY', 'LIGHT', 'MODERATE', 'ACTIVE', 'VERY_ACTIVE'].indexOf(v) >= 0 ? v : 'MODERATE';
    }
    function safeGoal(s) {
        const v = String(s || '').toUpperCase();
        return ['LOSE_WEIGHT', 'MAINTAIN', 'GAIN_WEIGHT', 'BUILD_MUSCLE', 'IMPROVE_HEALTH'].indexOf(v) >= 0 ? v : 'MAINTAIN';
    }
    function joinTastes(list) {
        if (!list || !list.length) return '未知';
        return list.map(function (x) {
            return typeof x === 'string' ? x : (x && x.name) ? x.name : String(x);
        }).join('、');
    }

    function buildEmphasizeNotes(tags) {
        if (!tags || !tags.length) return null;
        const like = [], dislike = [], fridge = [], gap = [], custom = [];
        tags.forEach(function (t) {
            const kind = t.kind || '';
            const name = t.name || '';
            if (!name || !String(name).trim()) return;
            if (kind === 'likes') like.push(name);
            else if (kind === 'dislikes') dislike.push(name);
            else if (kind === 'fridge') fridge.push(name);
            else if (kind === 'gap') gap.push(name);
            else custom.push(name);
        });
        let sb = '';
        if (like.length) sb += '请优先推荐/包含：' + like.join('、') + '；';
        if (dislike.length) sb += '请避开/不要推荐：' + dislike.join('、') + '；';
        if (fridge.length) sb += '可利用的已有食材：' + fridge.join('、') + '；';
        if (gap.length) sb += '重点关注营养缺口：' + gap.join('、') + '；';
        if (custom.length) sb += '其他要求：' + custom.join('、') + '；';
        return sb ? sb.slice(0, -1) : null;
    }

    function buildUserNotes(msg, tagNotes) {
        const parts = [];
        if (tagNotes && String(tagNotes).trim()) parts.push(tagNotes);
        const m = (msg || '').trim();
        if (m) parts.push('用户本轮原话：' + m);
        return parts.length ? parts.join('；') : null;
    }

    async function fallbackProfile() {
        const p = { gender: 'MALE', age: 30, heightCm: 170, weightKg: 65, activityLevel: 'MODERATE', healthGoal: 'MAINTAIN', tastePreferences: ['清淡'], region: null };
        try {
            const existing = await getProfile();
            if (existing) {
                if (existing.age != null) p.age = existing.age;
                if (existing.heightCm != null) p.heightCm = existing.heightCm;
                if (existing.weightKg != null) p.weightKg = existing.weightKg;
                if (existing.gender) p.gender = safeGender(existing.gender);
                if (existing.activityLevel) p.activityLevel = safeActivity(existing.activityLevel);
                if (existing.healthGoal) p.healthGoal = safeGoal(existing.healthGoal);
                if (existing.tastePreferences && existing.tastePreferences.length) p.tastePreferences = existing.tastePreferences;
                if (existing.region) p.region = existing.region;
            }
        } catch (e) {}
        return p;
    }

    async function buildChatContext(msg, todayDto, profile, emphasizeTags, history, suggestedRecipes) {
        const p = profile;
        let ctx = '【用户画像】' + p.gender + '，' + p.age + '岁，' + p.heightCm + 'cm / ' + p.weightKg +
            'kg，目标：' + p.healthGoal + '，活动：' + p.activityLevel + '，口味：' + joinTastes(p.tastePreferences) + '\n';
        try { const prefs = await buildPreferenceContext(); if (prefs) ctx += prefs; } catch (e) {}
        try { const fridge = await buildFridgeContext(); if (fridge) ctx += fridge; } catch (e) {}
        try { const persona = await buildPersonaContext(); if (persona) ctx += persona; } catch (e) {}
        if (todayDto && todayDto.totalItems > 0) {
            ctx += '【今日真实记录】有 ' + todayDto.totalItems + ' 条，共 ' + Math.round(todayDto.totalCalories) +
                ' kcal，蛋白 ' + Math.round(todayDto.totalProtein) + 'g，碳水 ' + Math.round(todayDto.totalCarbs) +
                'g，脂肪 ' + Math.round(todayDto.totalFat) + 'g\n';
        } else {
            ctx += '【今日真实记录】暂无\n';
        }
        const tagNotes = buildEmphasizeNotes(emphasizeTags);
        if (tagNotes && tagNotes.trim()) ctx += '【本轮会话强调标签·请务必重视】' + tagNotes + '\n';
        if (history && history.length) {
            const start = Math.max(0, history.length - 10);
            ctx += '【最近对话历史·用于理解上下文】\n';
            for (let i = start; i < history.length; i++) {
                const turn = history[i];
                const role = turn.role || '';
                const content = turn.content || '';
                if (String(content).trim()) ctx += (role === 'user' ? '用户' : '助手') + '：' + content + '\n';
            }
        }
        ctx += '当前用户说：' + msg;
        if (suggestedRecipes && suggestedRecipes.length) {
            let recCtx = '【本轮已推荐食谱·请勿重复推荐】';
            suggestedRecipes.forEach(function (sr) { if (sr.name) recCtx += sr.name + '、'; });
            recCtx += '\n';
            ctx = recCtx + ctx;
        }
        return ctx;
    }

    async function fallbackChat(msg, todayDto, profile, emphasizeTags, history, suggestedRecipes) {
        const resp = emptyResp();
        resp.fromAi = true;
        try {
            const ctx = await buildChatContext(msg, todayDto, profile, emphasizeTags, history, suggestedRecipes);
            const reply = await window.AI.chat([
                { role: 'system', content: ASSISTANT_SYSTEM_PROMPT },
                { role: 'user', content: ctx }
            ], { maxTokens: 800, temperature: 0.7 });
            resp.reply = reply || '';
        } catch (e) {
            resp.reply = '抱歉 AI 暂时离线，但简单指令我也能帮你：记体重 / 记饮食 / 冰箱有 X / 推荐 / 缺口';
            resp.fromAi = false;
        }
        return resp;
    }

    /* ===== AI 兜底意图解析（规则优先，规则未命中才走到这里，最小化 TOKEN 消耗） ===== */
    const AI_INTENT_PARSE_PROMPT = `你是 NutriAI 的意图识别层。根据「用户本轮原话 + 便利贴标签 + 最近对话历史」，判断用户是否想执行一次【数据写入操作】，并只输出一个 JSON 对象。

【可识别 intent】
1. WEIGHT_RECORD 记录体重 → entities: {"weightKg": 数字}
2. WATER_RECORD 记录饮水 → entities: {"amountMl": 数字}
3. FRIDGE_ADD 往冰箱加食材 → entities: {"items": ["食材1","食材2"]}
4. FRIDGE_REMOVE 从冰箱移除/用完食材 → entities: {"ingredient": "食材名"}
5. PREFERENCE 表达食物偏好 → entities: {"preferences": [{"foodName":"食物","preference":"LIKE"或"DISLIKE"}]}
6. FOOD_DIARY 记录吃了/喝了某食物 → entities: {"foodName":"食物","mealType":"早餐/午餐/晚餐/加餐","calories":数字或null,"protein":数字或null,"carbs":数字或null,"fat":数字或null,"amountGram":数字或null}
7. PROFILE_UPDATE 更新画像 → entities: {"age":数字或null,"heightCm":数字或null,"weightKg":数字或null,"healthGoal":"减脂/增肌/增重/维持"或null}
8. CHAT 以上都不是（闲聊、询问、查进度、求推荐等） → entities: {}

【便利贴标签·务必遵守】
- 便利贴是用户挂在本轮对话上的补充信息，种类：likes=喜欢 / dislikes=讨厌 / fridge=冰箱已有 / gap=营养缺口 / custom=其他要求（可能含「食谱「XX」」）
- 用户常用「这个」「那个」「它」「刚才那个」「记这个」等指代词，必须结合便利贴标签和历史理解指向
- 若便利贴里挂了「食谱「XX」」，且用户说「这个/它/记这个/就它」等，intent 应为 FOOD_DIARY，foodName 填 XX
- 便利贴本身不构成用户本轮的操作，只有用户的话确实指向某写入操作时才产生对应 intent
- 用户说「喜欢/讨厌 + 食物」优先识别为 PREFERENCE，而不是 FOOD_DIARY

【判断原则】
- 宁可判为 CHAT，也不要强行曲解；不确定就判 CHAT
- 只输出 JSON，不要任何多余文字、不要 markdown 代码块

【输出格式】
{"intent":"...","entities":{...},"reply":"..."}
- intent 为写入操作时：reply 填一句自然亲切的确认语（如"识别到体重 68kg，要记入吗？"）
- intent 为 CHAT 时：reply 填对用户这句话的自然回复，可结合便利贴标签和历史给简短有用的建议，用「你」不用「您」，1-3 句，不用 markdown 标题`;

    function buildAiIntentContext(msg, emphasizeTags, history, suggestedRecipes) {
        const parts = [];
        const tagNotes = buildEmphasizeNotes(emphasizeTags);
        if (tagNotes && tagNotes.trim()) parts.push('【便利贴标签】' + tagNotes);
        const tagRecipe = extractRecipeNameFromTags(emphasizeTags);
        if (tagRecipe) parts.push('【便利贴里挂的食谱名】' + tagRecipe);
        if (history && history.length) {
            const start = Math.max(0, history.length - 6);
            const turns = [];
            for (let i = start; i < history.length; i++) {
                const t = history[i];
                const content = t && t.content ? String(t.content).trim() : '';
                if (!content) continue;
                turns.push((t.role === 'user' ? '用户' : '助手') + '：' + content);
            }
            if (turns.length) parts.push('【最近对话】' + turns.join('；'));
        }
        if (suggestedRecipes && suggestedRecipes.length) {
            const names = suggestedRecipes.map(function (r) { return r && r.name ? r.name : ''; }).filter(Boolean);
            if (names.length) parts.push('【本轮已推荐食谱】' + names.join('、'));
        }
        parts.push('用户本轮原话：' + msg);
        return parts.join('\n');
    }

    async function aiParseIntent(msg, emphasizeTags, history, suggestedRecipes) {
        const ctx = buildAiIntentContext(msg, emphasizeTags, history, suggestedRecipes);
        const parsed = await window.AI.jsonResult([
            { role: 'system', content: AI_INTENT_PARSE_PROMPT },
            { role: 'user', content: ctx }
        ], { maxTokens: 350, temperature: 0.1 });
        return (parsed && typeof parsed === 'object') ? parsed : {};
    }

    function buildAiIntentResponse(parsed, msg) {
        const resp = emptyResp();
        const intent = parsed && parsed.intent ? String(parsed.intent).toUpperCase() : '';
        const ent = (parsed && parsed.entities && typeof parsed.entities === 'object') ? parsed.entities : {};
        const aiReply = parsed && parsed.reply ? String(parsed.reply).trim() : '';

        if (intent === 'WEIGHT_RECORD') {
            const w = parseFloat(ent.weightKg);
            if (isNaN(w) || w < 20 || w > 300) return null;
            const recordDate = tryExtractRelativeDate(msg);
            const dateLabel = recordDate === today() ? '今天' : recordDate;
            resp.reply = '识别到体重：**' + w + ' kg**（' + dateLabel + '），要记入体重记录吗？';
            resp.pendingActions.push(pendingAction('WEIGHT_RECORD', dateLabel + ' ' + w + ' kg', '/api/weight', { weightKg: w, recordDate: recordDate }, 'weight'));
            return resp;
        }
        if (intent === 'WATER_RECORD') {
            const ml = parseFloat(ent.amountMl);
            if (isNaN(ml) || ml <= 0) return null;
            const amountLabel = Math.round(ml) + ' ml';
            resp.reply = '识别到饮水：**' + amountLabel + '**，要记入饮水记录吗？';
            resp.pendingActions.push(pendingAction('WATER_RECORD', '饮水 ' + amountLabel, '/api/water', { amountMl: Math.round(ml), recordDate: today() }, 'water'));
            return resp;
        }
        if (intent === 'FRIDGE_ADD') {
            const items = Array.isArray(ent.items) ? ent.items.map(function (x) { return String(x).trim(); }).filter(Boolean) : [];
            if (!items.length) return null;
            resp.reply = '识别到冰箱食材：**' + items.join('、') + '**，要记入冰箱吗？';
            resp.pendingActions.push(pendingAction('FRIDGE_ADD', '记入冰箱：' + items.join('、'), '/api/assistant/fridge/remember', { items: items }, 'fridge'));
            return resp;
        }
        if (intent === 'FRIDGE_REMOVE') {
            const ing = ent.ingredient ? String(ent.ingredient).trim() : '';
            if (!ing) return null;
            resp.reply = '要从冰箱里移除「**' + ing + '**」吗？';
            resp.pendingActions.push(pendingAction('FRIDGE_REMOVE', '移除：' + ing, '/api/assistant/fridge/forget', { ingredient: ing }, 'fridge'));
            return resp;
        }
        if (intent === 'PREFERENCE') {
            const prefs = Array.isArray(ent.preferences) ? ent.preferences : [];
            const likes = [], dislikes = [];
            prefs.forEach(function (p) {
                const name = p && p.foodName ? String(p.foodName).trim() : '';
                if (!name) return;
                if (String(p && p.preference).toUpperCase() === 'DISLIKE') dislikes.push(name); else likes.push(name);
            });
            if (!likes.length && !dislikes.length) return null;
            let sb = '识别到偏好：';
            if (likes.length) sb += '喜欢「' + likes.join('、') + '」';
            if (likes.length && dislikes.length) sb += '，';
            if (dislikes.length) sb += '不吃「' + dislikes.join('、') + '」';
            sb += '。要记入偏好吗？';
            resp.reply = sb;
            likes.forEach(function (food) {
                resp.pendingActions.push(pendingAction('PREFERENCE', '喜欢：' + food, '/api/food-preference', { foodName: food, category: 'food', preference: 'LIKE' }, 'food'));
            });
            dislikes.forEach(function (food) {
                resp.pendingActions.push(pendingAction('PREFERENCE', '避开：' + food, '/api/food-preference', { foodName: food, category: 'food', preference: 'DISLIKE' }, 'food'));
            });
            return resp;
        }
        if (intent === 'FOOD_DIARY') {
            const foodName = ent.foodName ? String(ent.foodName).trim() : '';
            if (!foodName) return null;
            const mealType = normalizeMealType(ent.mealType || mealTypeForHour(new Date().getHours()));
            const cal = ent.calories != null ? parseFloat(ent.calories) : 0;
            const protein = ent.protein != null ? parseFloat(ent.protein) : null;
            const carbs = ent.carbs != null ? parseFloat(ent.carbs) : null;
            const fat = ent.fat != null ? parseFloat(ent.fat) : null;
            const amountGram = ent.amountGram != null ? parseFloat(ent.amountGram) : null;
            const diaryDate = tryExtractRelativeDate(msg);
            const summary = foodName + ' · ' + mealType + ' · ' + Math.round(nz(cal)) + ' kcal';
            const dateTip = diaryDate === today() ? '今天' : diaryDate;
            resp.reply = '识别到：**' + summary + '**（' + dateTip + '），要记入饮食日记吗？';
            resp.pendingActions.push(pendingAction('FOOD_DIARY', summary, '/api/food-diary', {
                foodName: foodName, mealType: mealType, calories: cal, protein: protein, carbs: carbs, fat: fat, amountGram: amountGram, recordDate: diaryDate
            }, 'food'));
            return resp;
        }
        if (intent === 'PROFILE_UPDATE') {
            const changes = [];
            const dto = {};
            const age = ent.age != null ? parseInt(ent.age, 10) : NaN;
            if (!isNaN(age) && age > 0 && age < 120) { dto.age = age; changes.push('年龄：' + age + '岁'); }
            const h = ent.heightCm != null ? parseFloat(ent.heightCm) : NaN;
            if (!isNaN(h) && h > 50 && h < 250) { dto.heightCm = h; changes.push('身高：' + h + 'cm'); }
            const w = ent.weightKg != null ? parseFloat(ent.weightKg) : NaN;
            if (!isNaN(w) && w > 20 && w < 300) { dto.weightKg = w; changes.push('体重：' + w + 'kg'); }
            const goalRaw = ent.healthGoal ? String(ent.healthGoal) : '';
            let goal = null;
            if (/减|瘦|lose/i.test(goalRaw)) goal = 'LOSE_WEIGHT';
            else if (/增肌|肌肉|build/i.test(goalRaw)) goal = 'BUILD_MUSCLE';
            else if (/增重|变重|gain/i.test(goalRaw)) goal = 'GAIN_WEIGHT';
            else if (/维持|保持|maintain/i.test(goalRaw)) goal = 'MAINTAIN';
            if (goal) {
                dto.healthGoal = goal;
                changes.push('目标：' + (goal === 'LOSE_WEIGHT' ? '减脂' : goal === 'BUILD_MUSCLE' ? '增肌' : goal === 'GAIN_WEIGHT' ? '增重' : '维持'));
            }
            if (!changes.length) return null;
            resp.reply = '识别到画像更新：**' + changes.join('、') + '**，要保存吗？';
            resp.pendingActions.push(pendingAction('PROFILE_UPDATE', changes.join('、'), '/api/user/profile', dto, 'profile', 'PUT'));
            return resp;
        }
        if (aiReply) {
            resp.reply = aiReply;
            resp.fromAi = true;
            return resp;
        }
        return null;
    }

    async function assistantChat(body) {
        body = body || {};
        const msg = String(body.message || '').trim();
        const emphasizeTags = body.emphasizeTags || [];
        const history = body.history || [];
        const suggestedRecipes = body.suggestedRecipes || [];

        if (!msg) {
            return ok(Object.assign(emptyResp(), {
                reply: '在呢 👋 我是你的 NutriAI 管家。今天想做点什么？记体重 / 记饮食 / 推荐菜 / 缺口分析 / 查看今日进度都行。'
            }));
        }

        const intent = matchIntent(msg, history);

        let todayDto = null;
        try { todayDto = (await diaryDaily(today())).data; } catch (e) {}
        const profileCache = await fallbackProfile();
        const resp = emptyResp();

        if (intent === 'QUERY_TODAY') {
            if (todayDto && todayDto.totalItems > 0) {
                resp.reply = '📋 今日记录\n\n· 共 **' + todayDto.totalItems + '** 条 · 总 **' + Math.round(todayDto.totalCalories) +
                    ' kcal**\n· 蛋白 ' + Math.round(todayDto.totalProtein) + 'g · 碳水 ' + Math.round(todayDto.totalCarbs) +
                    'g · 脂肪 ' + Math.round(todayDto.totalFat) + 'g';
                resp.data = todayDto;
                try {
                    const ws = (await weightStats()).data;
                    if (ws && ws.currentWeight != null) {
                        resp.tips.push('⚖️ 当前体重 **' + ws.currentWeight + ' kg** · 变化 ' + round1(ws.changeKg) + ' kg');
                    }
                } catch (e) {}
            } else {
                resp.reply = '📋 今日记录\n\n还没记任何饮食哦～\n直接说「吃了 一个鸡蛋 + 牛奶」就行';
                resp.tips.push('也可以告诉我「早餐吃了 XX」');
            }
            return ok(resp);
        }

        if (intent === 'WEEKLY_PLAN') {
            const planMsg = msg + '\n【任务】请按 7 天给出每日三餐的食谱规划表，每天 3 道菜，标注每道菜的热量估算与主要营养贡献，用「第N天」分段，控制在 7 段以内。';
            return ok(await fallbackChat(planMsg, todayDto, profileCache, emphasizeTags, history, suggestedRecipes));
        }

        if (intent === 'WEEK_SUMMARY') {
            try {
                const week = (await diaryWeekly()).data;
                let avgCal = 0, avgPro = 0;
                const days = week.length;
                week.forEach(function (d) { avgCal += nz(d.totalCalories); avgPro += nz(d.totalProtein); });
                if (days > 0) { avgCal = avgCal / days; avgPro = avgPro / days; }
                resp.reply = '📅 近 7 天\n\n· 有记录 **' + days + '** 天\n· 日均 **' + Math.round(avgCal) + ' kcal**\n· 日均蛋白 **' + Math.round(avgPro) + 'g**';
                resp.data = week;
                return ok(resp);
            } catch (e) {
                resp.reply = '这周数据暂时没拿到，再试试？';
                return ok(resp);
            }
        }

        if (intent === 'WEIGHT_RECORD') {
            const weight = tryExtractWeight(msg);
            if (weight == null) {
                resp.reply = '没听清具体体重，直接说「今天 68 kg」这样就行。';
                return ok(resp);
            }
            const recordDate = tryExtractRelativeDate(msg);
            const dateLabel = recordDate === today() ? '今天' : recordDate;
            resp.reply = '识别到体重：**' + weight + ' kg**（' + dateLabel + '），要记入体重记录吗？';
            resp.pendingActions.push(pendingAction('WEIGHT_RECORD', dateLabel + ' ' + weight + ' kg', '/api/weight', { weightKg: weight, recordDate: recordDate }, 'weight'));
            return ok(resp);
        }

        if (intent === 'WEIGHT_QUERY') {
            try {
                const ws = (await weightStats()).data;
                if (!ws || ws.totalRecords === 0 || ws.currentWeight == null) {
                    resp.reply = '⚖️ 体重还没记过\n直接告诉我「今天 68 kg」我就记住啦';
                    return ok(resp);
                }
                resp.reply = '⚖️ 体重记录\n\n· 当前 **' + ws.currentWeight + ' kg**\n· 总变化 **' + round1(ws.changeKg) + ' kg**\n· 共 **' + ws.totalRecords + '** 条记录';
                return ok(resp);
            } catch (e) {
                resp.reply = '⚖️ 体重还没记过\n直接告诉我「今天 68 kg」我就记住啦';
                return ok(resp);
            }
        }

        if (intent === 'WATER_QUERY') {
            try {
                const ws = (await waterStats()).data;
                const todayMl = ws.todayAmountMl != null ? ws.todayAmountMl : 0;
                const targetMl = ws.targetMl != null ? ws.targetMl : 2000;
                const pct = ws.todayPercent != null ? ws.todayPercent : 0;
                let remain = targetMl - todayMl;
                if (remain < 0) remain = 0;
                const extra = todayMl === 0 ? '今天还没记饮水哦，说「喝了 500ml 水」就能记一笔。' : (remain > 0 ? '还差 **' + Math.round(remain) + ' ml**，继续补水 💪' : '已达标 ✅');
                resp.reply = '💧 今日饮水\n\n· 已喝 **' + Math.round(todayMl) + ' ml** / 目标 **' + Math.round(targetMl) + ' ml**\n· 达标率 **' + Math.round(pct) + '%**，' + extra;
                resp.data = ws;
                return ok(resp);
            } catch (e) {
                resp.reply = '饮水数据暂时没拿到，再试试？';
                return ok(resp);
            }
        }

        if (intent === 'WATER_RECORD') {
            const amount = extractWaterAmountMl(msg);
            const amountLabel = Math.round(amount) + ' ml';
            resp.reply = '识别到饮水：**' + amountLabel + '**，要记入饮水记录吗？';
            resp.pendingActions.push(pendingAction('WATER_RECORD', '饮水 ' + amountLabel, '/api/water', { amountMl: amount, recordDate: today() }, 'water'));
            return ok(resp);
        }

        if (intent === 'FRIDGE_ADD') {
            const items = splitIngredients(msg);
            if (items.length) {
                resp.reply = '识别到冰箱食材：**' + items.join('、') + '**，要记入冰箱吗？';
                resp.pendingActions.push(pendingAction('FRIDGE_ADD', '记入冰箱：' + items.join('、'), '/api/assistant/fridge/remember', { items: items }, 'fridge'));
                return ok(resp);
            }
        }

        if (intent === 'FRIDGE_LIST') {
            const list = (await fridgeList()).data;
            if (!list.length) {
                resp.reply = '🧊 冰箱记忆还是空的。告诉我「我家有鸡胸肉、西兰花」之类的我就记住啦。';
            } else {
                resp.reply = '🧊 你家冰箱里有 **' + list.length + '** 样：' + list.join('、') + '。';
            }
            return ok(resp);
        }

        if (intent === 'FRIDGE_CLEAR') {
            resp.reply = '确认要**清空**冰箱里所有食材吗？';
            resp.pendingActions.push(pendingAction('FRIDGE_CLEAR', '清空冰箱', '/api/assistant/fridge/forget', { mode: 'all' }, 'fridge'));
            return ok(resp);
        }

        if (intent === 'FRIDGE_REMOVE') {
            const item = await findFridgeItem(msg);
            if (item) {
                resp.reply = '要从冰箱里移除「**' + item + '**」吗？';
                resp.pendingActions.push(pendingAction('FRIDGE_REMOVE', '移除：' + item, '/api/assistant/fridge/forget', { ingredient: item }, 'fridge'));
                return ok(resp);
            }
        }

        if (intent === 'UNDO_LAST_DIARY') {
            try {
                const all = await window.DB.all('foodDiaries');
                all.sort(function (a, b) { return (b.createdAt || '') > (a.createdAt || '') ? 1 : -1; });
                if (!all.length) {
                    resp.reply = '没有找到可以撤销的饮食记录～';
                    return ok(resp);
                }
                const last = all[0];
                resp.reply = '要撤销这条记录吗？**「' + last.foodName + '」**· ' + Math.round(nz(last.calories)) + ' kcal';
                resp.pendingActions.push(pendingAction('UNDO_DIARY', '撤销：' + last.foodName, '/api/food-diary/' + last.id, { id: last.id }, 'food', 'DELETE'));
                return ok(resp);
            } catch (e) {
                resp.reply = '撤销失败了：' + e.message;
                return ok(resp);
            }
        }

        if (intent === 'PREFERENCE') {
            const parsed = parsePreferences(msg);
            if (parsed.length) {
                const likes = [], dislikes = [];
                parsed.forEach(function (p) {
                    if (p[1] === 'DISLIKE') dislikes.push(p[0]); else likes.push(p[0]);
                });
                let sb = '识别到偏好：';
                if (likes.length) sb += '喜欢「' + likes.join('、') + '」';
                if (likes.length && dislikes.length) sb += '，';
                if (dislikes.length) sb += '不吃「' + dislikes.join('、') + '」';
                sb += '。要记入偏好吗？';
                resp.reply = sb;
                likes.forEach(function (food) {
                    resp.pendingActions.push(pendingAction('PREFERENCE', '喜欢：' + food, '/api/food-preference', { foodName: food, category: 'food', preference: 'LIKE' }, 'food'));
                });
                dislikes.forEach(function (food) {
                    resp.pendingActions.push(pendingAction('PREFERENCE', '避开：' + food, '/api/food-preference', { foodName: food, category: 'food', preference: 'DISLIKE' }, 'food'));
                });
                return ok(resp);
            }
        }

        if (intent === 'FOOD_DIARY') {
            try {
                let recognized = null;
                const recipeIdx = extractRecipeIndex(msg);
                if (recipeIdx !== -1 && suggestedRecipes && suggestedRecipes.length) {
                    const idx = recipeIdx === -2 ? suggestedRecipes.length - 1 : recipeIdx;
                    if (idx >= 0 && idx < suggestedRecipes.length) {
                        const picked = suggestedRecipes[idx];
                        const name = picked ? picked.name : null;
                        const cal = picked ? picked.calories : null;
                        if (name && typeof name === 'string' && name.trim() && typeof cal === 'number') {
                            recognized = { foodName: name, mealType: mealTypeForHour(new Date().getHours()), calories: cal, proteinGrams: null, carbsGrams: null, fatGrams: null, servingSize: null };
                        }
                    }
                }
                if (!recognized) {
                    const tagRecipe = extractRecipeNameFromTags(emphasizeTags);
                    if (tagRecipe && matchesAny(msg, ['这个', '这道', '那道'])) {
                        const cal = findCaloriesByRecipeName(suggestedRecipes, tagRecipe);
                        const meal = extractMealType(msg);
                        recognized = { foodName: tagRecipe, mealType: meal || mealTypeForHour(new Date().getHours()), calories: cal != null ? cal : 0, proteinGrams: null, carbsGrams: null, fatGrams: null, servingSize: null };
                    }
                }
                if (!recognized) {
                    recognized = (await recognizeFood(msg)).data;
                }
                const inheritedMeal = inheritMealTypeFromHistory(msg, history);
                if (inheritedMeal && extractMealType(msg) == null) recognized.mealType = inheritedMeal;
                const mealType = normalizeMealType(recognized.mealType);
                const diaryDate = tryExtractRelativeDate(msg);
                const summary = recognized.foodName + ' · ' + mealType + ' · ' + Math.round(nz(recognized.calories)) + ' kcal';
                const dateTip = diaryDate === today() ? '今天' : diaryDate;
                resp.reply = '识别到：**' + summary + '**（' + dateTip + '），要记入饮食日记吗？';
                resp.pendingActions.push(pendingAction('FOOD_DIARY', summary, '/api/food-diary', {
                    foodName: recognized.foodName,
                    mealType: mealType,
                    calories: recognized.calories,
                    protein: recognized.proteinGrams,
                    carbs: recognized.carbsGrams,
                    fat: recognized.fatGrams,
                    amountGram: recognized.servingSize,
                    recordDate: diaryDate
                }, 'food'));
                return ok(resp);
            } catch (e) {
                resp.reply = '抱歉，这次没识别出来。试试直接说「早餐吃了一个鸡蛋加 100g 燕麦」？';
                return ok(resp);
            }
        }

        if (intent === 'GAP') {
            try {
                const gap = (await coachGap()).data;
                resp.data = gap;
                const insight = gap.aiInsight || ('近 7 日有 ' + gap.trackedDays + ' 天记录');
                resp.reply = '📊 营养缺口\n\n' + insight;
                return ok(resp);
            } catch (e) {
                resp.reply = '缺口分析暂时没跑出来，稍后再试～';
                return ok(resp);
            }
        }

        if (intent === 'RE_RECOMMEND') {
            const tagNotes = buildEmphasizeNotes(emphasizeTags);
            const notes = buildUserNotes(msg, tagNotes);
            try {
                const rr = (await recommendMeals(profileCache, notes)).data;
                resp.data = rr;
                const prefix = containsAny(msg, ['别管', '不用管', '不管', '忽略', '别用', '不要用'])
                    ? '🥗 好的，这次不参考冰箱存货，重新给你推荐 👇\n\n' : '🥗 换一批来了 👇\n\n';
                resp.reply = prefix + (rr.summary != null ? rr.summary : '');
                resp.tips.push('想要更多可以说「换一批」，或者告诉我口味偏好');
                try { await saveHistory(profileCache, rr, rr.aiProvider); } catch (e) {}
                return ok(resp);
            } catch (e) {
                resp.reply = (e && e.message) ? e.message : '推荐引擎暂时离线，稍后再试试～';
                return ok(resp);
            }
        }

        if (intent === 'RECOMMEND') {
            const tagNotes = buildEmphasizeNotes(emphasizeTags);
            const notes = buildUserNotes(msg, tagNotes);
            const ignoreFridge = containsAny(msg, ['别管', '不用管', '不管', '忽略', '别用', '不要用', '别考虑', '不用考虑', '别参考', '不要参考']);
            const fridge = ignoreFridge ? [] : (await fridgeList()).data;
            try {
                let rr;
                if (fridge.length) {
                    rr = (await coachFridge({ profile: profileCache, ingredients: fridge, notes: notes })).data;
                } else {
                    rr = (await recommendMeals(profileCache, notes)).data;
                }
                resp.data = rr;
                resp.reply = rr.summary != null ? '🥗 今日推荐\n\n' + rr.summary : '🥗 已生成个性化推荐！';
                try { await saveHistory(profileCache, rr, rr.aiProvider); } catch (e) {}
                return ok(resp);
            } catch (e) {
                resp.reply = (e && e.message) ? e.message : '推荐引擎暂时离线，稍后再试试～';
                return ok(resp);
            }
        }

        if (intent === 'PROGRESS') {
            try {
                const f = (await coachFeedback({ profile: profileCache })).data;
                resp.data = f;
                resp.reply = f.message != null ? f.message : '今日反馈已更新 👇';
                if (f.remainingSummary) resp.actions.push(f.remainingSummary);
                return ok(resp);
            } catch (e) {
                resp.reply = '反馈计算暂时没跑出来，稍后再试。';
                return ok(resp);
            }
        }

        if (intent === 'PROFILE_UPDATE') {
            try {
                const existing = await getProfile() || {};
                const dto = Object.assign({}, existing);
                let changed = false;
                const changes = [];
                const ageM = msg.match(/(\d{2,3})岁/);
                if (ageM) { dto.age = parseInt(ageM[1], 10); changed = true; changes.push('年龄：' + ageM[1] + '岁'); }
                const hM = msg.match(/(\d{3})\s*(?:cm|厘米)/);
                if (hM) { dto.heightCm = parseFloat(hM[1]); changed = true; changes.push('身高：' + hM[1] + 'cm'); }
                const wM = msg.match(/([1-9]\d{0,2}(?:\.\d{1,2})?)\s*(?:kg|公斤)/);
                if (wM) { dto.weightKg = parseFloat(wM[1]); changed = true; changes.push('体重：' + wM[1] + 'kg'); }
                if (containsAny(msg, ['减脂', '减肥', '瘦'])) { dto.healthGoal = 'LOSE_WEIGHT'; changed = true; changes.push('目标：减脂'); }
                else if (containsAny(msg, ['增肌', '肌肉', '长肉'])) { dto.healthGoal = 'BUILD_MUSCLE'; changed = true; changes.push('目标：增肌'); }
                else if (containsAny(msg, ['增重', '变重'])) { dto.healthGoal = 'GAIN_WEIGHT'; changed = true; changes.push('目标：增重'); }
                else if (containsAny(msg, ['维持', '保持', '稳定'])) { dto.healthGoal = 'MAINTAIN'; changed = true; changes.push('目标：维持'); }
                if (changed) {
                    resp.reply = '识别到画像更新：**' + changes.join('、') + '**，要保存吗？';
                    resp.pendingActions.push(pendingAction('PROFILE_UPDATE', changes.join('、'), '/api/user/profile', dto, 'profile', 'PUT'));
                    return ok(resp);
                }
            } catch (e) {}
        }

        if (intent === 'HELP') {
            resp.reply = '我是你的 NutriAI 全能管家，可以帮你做这些 👇';
            resp.actions.push('⚖️ 记体重：「今天 68 kg」 → 确认后记录');
            resp.actions.push('🍽️ 记饮食：「早餐吃了鸡蛋 + 牛奶」 → 确认后记录');
            resp.actions.push('🧊 记冰箱：「我家有鸡胸肉、西兰花」 → 确认后记录');
            resp.actions.push('💚 记喜好：「我喜欢吃辣 / 讨厌香菜」 → 确认后记录');
            resp.actions.push('🎭 AI设定：「你扮演温柔的女友」 → 存入看板');
            resp.actions.push('🥗 要推荐：「今晚吃什么」');
            resp.actions.push('📊 查缺口：「我缺什么」');
            resp.actions.push('📋 查进度：「今天吃了多少」');
            resp.tips.push('所有写入操作都会先问你确认，不会偷偷记东西 👀');
            return ok(resp);
        }

        // 规则未命中 → AI 兜底：先做结构化意图解析（规则优先、AI 兜底，仅此处消耗 AI）
        try {
            const parsed = await aiParseIntent(msg, emphasizeTags, history, suggestedRecipes);
            const aiResp = buildAiIntentResponse(parsed, msg);
            if (aiResp && aiResp.reply) {
                aiResp.fromAi = true;
                return ok(aiResp);
            }
        } catch (e) { /* 解析失败则降级为纯文本兜底 */ }
        return ok(await fallbackChat(msg, todayDto, profileCache, emphasizeTags, history, suggestedRecipes));
    }

    async function assistantChatStream(body) {
        const stream = new ReadableStream({
            async start(controller) {
                const enc = new TextEncoder();
                const push = function (s) { controller.enqueue(enc.encode(s)); };
                try {
                    const msg = String((body && body.message) || '').trim();
                    const intent = matchIntent(msg, (body && body.history) || []);
                    if (intent !== 'FALLBACK_AI') {
                        const resp = await assistantChat(body);
                        push('data: ' + JSON.stringify(resp.data) + '\n\n');
                        push('data: [DONE]\n\n');
                    } else {
                        // AI 兜底：先尝试结构化意图解析，命中写入操作则一次性返回确认卡
                        let aiResp = null;
                        try {
                            const parsed = await aiParseIntent(msg, (body && body.emphasizeTags) || [], (body && body.history) || [], (body && body.suggestedRecipes) || []);
                            aiResp = buildAiIntentResponse(parsed, msg);
                            if (aiResp && aiResp.reply) aiResp.fromAi = true;
                            else aiResp = null;
                        } catch (e) { aiResp = null; }
                        if (aiResp) {
                            push('data: ' + JSON.stringify(aiResp) + '\n\n');
                            push('data: [DONE]\n\n');
                        } else {
                            let todayDto = null;
                            try { todayDto = (await diaryDaily(today())).data; } catch (e) {}
                            const profileCache = await fallbackProfile();
                            const ctx = await buildChatContext(msg, todayDto, profileCache,
                                (body && body.emphasizeTags) || [], (body && body.history) || [], (body && body.suggestedRecipes) || []);
                            try {
                                await window.AI.chatStream([
                                    { role: 'system', content: ASSISTANT_SYSTEM_PROMPT },
                                    { role: 'user', content: ctx }
                                ], function (token) {
                                    push('data: ' + JSON.stringify({ token: token }) + '\n\n');
                                }, { maxTokens: 800, temperature: 0.7 });
                            } catch (e) {
                                push('data: ' + JSON.stringify({ reply: 'AI 暂时离线，但简单指令我也能帮你：记体重 / 记饮食 / 冰箱有 X / 推荐 / 缺口' }) + '\n\n');
                            }
                            push('data: [DONE]\n\n');
                        }
                    }
                    controller.close();
                } catch (e) {
                    try { push('data: ' + JSON.stringify({ reply: '处理出错' }) + '\n\n'); push('data: [DONE]\n\n'); } catch (e2) {}
                    try { controller.close(); } catch (e2) {}
                }
            }
        });
        return { ok: true, status: 200, body: stream };
    }

    async function proactiveTip() {
        let items = 0, cal = 0, goal = 0;
        try {
            const r = (await diaryDaily(today())).data;
            if (r) {
                items = r.totalItems || 0;
                cal = nz(r.totalCalories);
                goal = nz(r.calorieGoal);
            }
        } catch (e) {}
        let tip;
        if (items === 0) {
            tip = '今天还没记饮食。说一句「早餐吃了个鸡蛋」，我就帮你记下并分析营养。';
        } else if (goal > 0) {
            const pct = Math.round(cal / goal * 100);
            if (pct < 50) tip = '今日已摄入 ' + Math.round(cal) + ' kcal（约 ' + pct + '%），进度偏低，别忘了按时用餐。';
            else if (pct < 95) tip = '今日已摄入 ' + Math.round(cal) + ' kcal（约 ' + pct + '%），还剩约 ' + Math.round(goal - cal) + ' kcal 额度，晚餐注意均衡。';
            else tip = '今日已接近/超出热量目标（约 ' + pct + '%），晚餐建议清淡收尾。';
        } else {
            tip = '今日已记录 ' + items + ' 笔。设置热量目标后，我就能帮你盯住每天还能吃多少。';
        }
        return ok({ tip: tip, items: items, calories: Math.round(cal), calPercent: goal > 0 ? Math.round(cal / goal * 100) : 0 });
    }

    async function executePendingAction(action) {
        if (!action) return fail('动作数据缺失');
        const type = action.type;
        const payload = action.payload || {};
        try {
            if (type === 'WEIGHT_RECORD') return await addWeight({ weightKg: payload.weightKg, recordDate: payload.recordDate });
            if (type === 'WATER_RECORD') return await addWater({ amountMl: payload.amountMl, recordDate: payload.recordDate });
            if (type === 'FRIDGE_ADD') return await fridgeRemember(payload.items || []);
            if (type === 'FRIDGE_CLEAR') return await fridgeForgetAll();
            if (type === 'FRIDGE_REMOVE') return await fridgeForgetOne(payload.ingredient);
            if (type === 'UNDO_DIARY') return await deleteDiary(payload.id);
            if (type === 'PREFERENCE') return await setPreference(payload.foodName, payload.category, payload.preference);
            if (type === 'FOOD_DIARY') return await addDiary(payload);
            if (type === 'PROFILE_UPDATE') return ok(await saveProfile(payload));
            return fail('暂不支持该操作');
        } catch (e) {
            return fail(e.message || '操作失败');
        }
    }

    window.LocalApi = {
        init: init,
        getProfile: getProfile,
        saveProfile: saveProfile,
        getRail: getRail,
        saveRail: saveRail,
        weightStats: weightStats,
        weightChart: weightChart,
        weightPage: weightPage,
        addWeight: addWeight,
        deleteWeight: deleteWeight,
        waterStats: waterStats,
        waterChart: waterChart,
        waterPage: waterPage,
        addWater: addWater,
        deleteWater: deleteWater,
        diaryDaily: diaryDaily,
        diaryPage: diaryPage,
        diaryWeekly: diaryWeekly,
        diaryTrend: diaryTrend,
        diaryWeeklyCompare: diaryWeeklyCompare,
        addDiary: addDiary,
        updateDiary: updateDiary,
        deleteDiary: deleteDiary,
        calculateGoals: calculateGoals,
        recommendGoals: recommendGoals,
        listPreferences: listPreferences,
        setPreference: setPreference,
        deletePreference: deletePreference,
        buildPreferenceContext: buildPreferenceContext,
        listFavorites: listFavorites,
        checkFavorite: checkFavorite,
        addFavorite: addFavorite,
        removeFavorite: removeFavorite,
        removeFavoriteByName: removeFavoriteByName,
        saveRecipeBook: saveRecipeBook,
        listRecipeBook: listRecipeBook,
        deleteRecipeBook: deleteRecipeBook,
        useRecipe: useRecipe,
        saveHistory: saveHistory,
        listHistory: listHistory,
        getHistoryDetail: getHistoryDetail,
        deleteHistory: deleteHistory,
        fridgeList: fridgeList,
        fridgeListItems: fridgeListItems,
        fridgeRemember: fridgeRemember,
        fridgeForgetOne: fridgeForgetOne,
        fridgeForgetAll: fridgeForgetAll,
        buildFridgeContext: buildFridgeContext,
        listPersonaTags: listPersonaTags,
        addPersonaTag: addPersonaTag,
        removePersonaTag: removePersonaTag,
        removePersonaTagByName: removePersonaTagByName,
        clearPersonaTags: clearPersonaTags,
        buildPersonaContext: buildPersonaContext,
        recognizeFood: recognizeFood,
        coachGap: coachGap,
        coachFeedback: coachFeedback,
        coachFridge: coachFridge,
        weeklyReport: weeklyReport,
        recommendMeals: recommendMeals,
        assistantChat: assistantChat,
        assistantChatStream: assistantChatStream,
        proactiveTip: proactiveTip,
        executePendingAction: executePendingAction
    };
})();