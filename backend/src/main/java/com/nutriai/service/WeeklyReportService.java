package com.nutriai.service;

import com.nutriai.ai.AiService;
import com.nutriai.ai.AiServiceFactory;
import com.nutriai.dto.DailyNutritionDto;
import com.nutriai.dto.WaterStatsDto;
import com.nutriai.dto.WeeklyReportResponse;
import com.nutriai.entity.FoodDiary;
import com.nutriai.entity.User;
import com.nutriai.entity.UserProfile;
import com.nutriai.entity.WaterIntake;
import com.nutriai.entity.WeeklyReport;
import com.nutriai.entity.WeightRecord;
import com.nutriai.repository.FoodDiaryRepository;
import com.nutriai.repository.UserProfileRepository;
import com.nutriai.repository.UserRepository;
import com.nutriai.repository.WaterIntakeRepository;
import com.nutriai.repository.WeeklyReportRepository;
import com.nutriai.repository.WeightRecordRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.List;
import java.util.Locale;
import java.util.Optional;

/**
 * AI 健康周报服务 —— 聚合用户近 7 天的饮食、体重、饮水数据，
 * 优先调用 AI 生成周报，未配置 AI 时降级为本地规则生成，保证功能始终可用。
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class WeeklyReportService {

    private static final String SYSTEM_PROMPT =
            "你是一位专业的营养师与健康管理助手。请根据用户本周的健康数据（饮食、体重、饮水、目标），" +
            "生成一份温暖、具体、可执行的一周健康报告。必须使用 Markdown 输出，包含四个二级标题小节：" +
            "## 本周概览、## 饮食分析、## 体重与饮水、## 下周建议。" +
            "语言亲切自然、避免说教和空话，建议要具体可落地，全文控制在 500 字以内。";

    private final AiServiceFactory aiServiceFactory;
    private final FoodDiaryService foodDiaryService;
    private final WaterIntakeService waterIntakeService;
    private final WeightRecordRepository weightRecordRepository;
    private final UserProfileRepository userProfileRepository;
    private final FoodDiaryRepository foodDiaryRepository;
    private final WaterIntakeRepository waterIntakeRepository;
    private final WeeklyReportRepository weeklyReportRepository;
    private final UserRepository userRepository;

    public WeeklyReportResponse generate(Long userId) {
        return generate(userId, false);
    }

    public WeeklyReportResponse generate(Long userId, boolean force) {
        LocalDate end = LocalDate.now();
        LocalDate start = end.minusDays(6);

        String fingerprint = computeFingerprint(userId);

        // 命中缓存且数据未变化时直接返回，避免每次打开页面都重复调用 AI
        Optional<WeeklyReport> cached = weeklyReportRepository
                .findByUserIdAndWeekStartAndWeekEnd(userId, start, end);
        if (!force && cached.isPresent() && fingerprint.equals(cached.get().getDataFingerprint())) {
            return toResponse(cached.get());
        }

        Agg agg = aggregate(userId, start, end);

        String report;
        String provider;

        AiService ai = aiServiceFactory.getService();
        provider = ai != null ? ai.getProviderName() : "mock";
        if (ai != null && !"mock".equals(provider)) {
            try {
                String generated = ai.chatWithContext(SYSTEM_PROMPT, buildUserContext(agg));
                if (generated == null || generated.isBlank()) {
                    report = buildLocalReport(agg);
                    provider = "local";
                } else {
                    report = generated;
                }
            } catch (Exception e) {
                log.warn("AI 周报生成失败，降级为本地规则: {}", e.getMessage());
                report = buildLocalReport(agg);
                provider = "local";
            }
        } else {
            report = buildLocalReport(agg);
            provider = "local";
        }

        WeeklyReport saved = saveReport(userId, start, end, agg, report, provider, fingerprint,
                cached.orElse(null));
        return toResponse(saved);
    }

    /** 计算数据指纹：饮食/体重/饮水记录数 + 三者最新记录时间，任一变化即视为有新数据 */
    private String computeFingerprint(Long userId) {
        long food = foodDiaryRepository.countByUserId(userId);
        long weight = weightRecordRepository.countByUserId(userId);
        long water = waterIntakeRepository.countByUserId(userId);
        long latest = latestActivityEpoch(userId);
        return food + "|" + weight + "|" + water + "|" + latest;
    }

    private long latestActivityEpoch(Long userId) {
        long latest = 0;
        Optional<FoodDiary> fd = foodDiaryRepository.findFirstByUserIdOrderByCreatedAtDesc(userId);
        latest = maxEpoch(latest, fd.map(FoodDiary::getCreatedAt).orElse(null));
        Optional<WeightRecord> wr = weightRecordRepository.findFirstByUserIdOrderByCreatedAtDesc(userId);
        latest = maxEpoch(latest, wr.map(WeightRecord::getCreatedAt).orElse(null));
        Optional<WaterIntake> wi = waterIntakeRepository.findFirstByUserIdOrderByCreatedAtDesc(userId);
        latest = maxEpoch(latest, wi.map(WaterIntake::getCreatedAt).orElse(null));
        return latest;
    }

    private long maxEpoch(long current, LocalDateTime dt) {
        if (dt == null) return current;
        long epoch = dt.atZone(ZoneId.systemDefault()).toInstant().toEpochMilli();
        return Math.max(current, epoch);
    }

    private WeeklyReport saveReport(Long userId, LocalDate start, LocalDate end, Agg agg,
                                    String report, String provider, String fingerprint, WeeklyReport existing) {
        WeeklyReport entity = existing != null ? existing : new WeeklyReport();
        if (entity.getUser() == null) {
            entity.setUser(userRepository.findById(userId).orElse(null));
        }
        entity.setWeekStart(start);
        entity.setWeekEnd(end);
        entity.setReportMarkdown(report);
        entity.setAvgCalories(agg.avgCal);
        entity.setAvgProtein(agg.avgPro);
        entity.setAvgCarbs(agg.avgCarbs);
        entity.setAvgFat(agg.avgFat);
        entity.setWeightChangeKg(agg.weightChange);
        entity.setTotalWaterMl(agg.water.getWeekTotalMl());
        entity.setRecordDays(agg.recordDays);
        entity.setTotalItems(agg.totalItems);
        entity.setAiProvider(provider);
        entity.setDataFingerprint(fingerprint);
        return weeklyReportRepository.save(entity);
    }

    private WeeklyReportResponse toResponse(WeeklyReport r) {
        return new WeeklyReportResponse(
                r.getReportMarkdown(),
                r.getWeekStart().toString(),
                r.getWeekEnd().toString(),
                r.getAvgCalories(),
                r.getAvgProtein(),
                r.getAvgCarbs(),
                r.getAvgFat(),
                r.getWeightChangeKg(),
                r.getTotalWaterMl(),
                r.getRecordDays() != null ? r.getRecordDays() : 0,
                r.getTotalItems() != null ? r.getTotalItems() : 0,
                r.getAiProvider()
        );
    }

    /** 聚合近 7 天饮食、体重、饮水数据 */
    private Agg aggregate(Long userId, LocalDate start, LocalDate end) {
        List<DailyNutritionDto> weekly = foodDiaryService.getWeeklySummary(userId, end);

        double calSum = 0, proSum = 0, carbsSum = 0, fatSum = 0;
        double calGoal = 0, proGoal = 0, carbsGoal = 0, fatGoal = 0;
        int recordDays = 0, totalItems = 0, goalDays = 0;

        for (DailyNutritionDto d : weekly) {
            if (d.getTotalItems() > 0) {
                recordDays++;
                totalItems += d.getTotalItems();
                calSum += nz(d.getTotalCalories());
                proSum += nz(d.getTotalProtein());
                carbsSum += nz(d.getTotalCarbs());
                fatSum += nz(d.getTotalFat());
            }
            if (d.getCalorieGoal() != null && d.getCalorieGoal() > 0) {
                goalDays++;
                calGoal += nz(d.getCalorieGoal());
                proGoal += nz(d.getProteinGoal());
                carbsGoal += nz(d.getCarbsGoal());
                fatGoal += nz(d.getFatGoal());
            }
        }

        List<WeightRecord> weekWeights = weightRecordRepository
                .findByUserIdAndRecordDateAfterOrderByRecordDateAsc(userId, start);
        double weightChange = 0;
        if (weekWeights.size() >= 2) {
            double first = weekWeights.get(0).getWeightKg();
            double last = weekWeights.get(weekWeights.size() - 1).getWeightKg();
            weightChange = round1(last - first);
        }

        WaterStatsDto water = waterIntakeService.getStats(userId);
        UserProfile profile = userProfileRepository.findByUserId(userId).orElse(null);

        Agg a = new Agg();
        a.start = start;
        a.end = end;
        a.recordDays = recordDays;
        a.totalItems = totalItems;
        a.avgCal = recordDays > 0 ? round1(calSum / recordDays) : 0;
        a.avgPro = recordDays > 0 ? round1(proSum / recordDays) : 0;
        a.avgCarbs = recordDays > 0 ? round1(carbsSum / recordDays) : 0;
        a.avgFat = recordDays > 0 ? round1(fatSum / recordDays) : 0;
        a.targetCal = goalDays > 0 ? round1(calGoal / goalDays) : 0;
        a.targetPro = goalDays > 0 ? round1(proGoal / goalDays) : 0;
        a.targetCarbs = goalDays > 0 ? round1(carbsGoal / goalDays) : 0;
        a.targetFat = goalDays > 0 ? round1(fatGoal / goalDays) : 0;
        a.weightChange = weightChange;
        a.hasWeight = !weekWeights.isEmpty();
        a.water = water;
        a.healthGoal = profile != null ? profile.getHealthGoal() : null;
        return a;
    }

    private String buildUserContext(Agg a) {
        StringBuilder sb = new StringBuilder();
        sb.append("【统计周期】").append(a.start).append(" ~ ").append(a.end).append("\n");
        if (a.recordDays == 0) {
            sb.append("【饮食】本周暂无饮食记录。\n");
        } else {
            sb.append("【饮食】有记录 ").append(a.recordDays).append(" 天，共 ").append(a.totalItems)
                    .append(" 条；有记录日日均：热量 ").append(fmt(a.avgCal))
                    .append(" kcal、蛋白质 ").append(fmt(a.avgPro))
                    .append(" g、碳水 ").append(fmt(a.avgCarbs))
                    .append(" g、脂肪 ").append(fmt(a.avgFat)).append(" g。\n");
        }
        if (a.targetCal > 0) {
            sb.append("【目标】热量 ").append(fmt(a.targetCal))
                    .append(" kcal、蛋白质 ").append(fmt(a.targetPro))
                    .append(" g、碳水 ").append(fmt(a.targetCarbs))
                    .append(" g、脂肪 ").append(fmt(a.targetFat)).append(" g。\n");
        }
        if (a.hasWeight) {
            sb.append("【体重】本周变化 ").append(fmt1(a.weightChange)).append(" kg（正数表示增加，负数表示减少）。\n");
        } else {
            sb.append("【体重】本周暂无体重记录。\n");
        }
        sb.append("【饮水】本周累计 ").append(fmt(a.water.getWeekTotalMl()))
                .append(" ml，日均 ").append(fmt(a.water.getWeekAvgMl()))
                .append(" ml（目标 ").append(fmt(a.water.getTargetMl())).append(" ml）。\n");
        if (a.healthGoal != null && !a.healthGoal.isBlank()) {
            sb.append("【用户目标】").append(a.healthGoal).append("\n");
        }
        sb.append("\n请根据以上数据生成一周健康报告。");
        return sb.toString();
    }

    /** 本地规则兜底：无 AI 配置时也能生成可用的周报 */
    private String buildLocalReport(Agg a) {
        StringBuilder sb = new StringBuilder();
        sb.append("## 本周概览\n\n");
        if (a.recordDays == 0 && !a.hasWeight) {
            sb.append("这一周你还没留下多少记录，不妨从明天开始随手记一笔，哪怕是喝一杯水。\n\n");
        } else {
            sb.append("本周你坚持记录了 ").append(a.recordDays).append(" 天饮食");
            if (a.hasWeight) sb.append("，并持续关注体重");
            sb.append("。这是很不错的一步。\n\n");
        }

        sb.append("## 饮食分析\n\n");
        if (a.recordDays == 0) {
            sb.append("- 暂无饮食数据，暂不评估。\n\n");
        } else {
            sb.append("- 日均摄入约 ").append(fmt(a.avgCal)).append(" kcal");
            if (a.targetCal > 0) sb.append("（目标 ").append(fmt(a.targetCal)).append(" kcal）");
            sb.append("\n");
            sb.append("- 蛋白质日均 ").append(fmt(a.avgPro))
                    .append(" g、碳水 ").append(fmt(a.avgCarbs))
                    .append(" g、脂肪 ").append(fmt(a.avgFat)).append(" g\n\n");
        }

        sb.append("## 体重与饮水\n\n");
        if (a.hasWeight) {
            if (a.weightChange > 0) {
                sb.append("- 体重较周初上升 ").append(fmt1(a.weightChange)).append(" kg，注意控制热量与盐分。\n");
            } else if (a.weightChange < 0) {
                sb.append("- 体重较周初下降 ").append(fmt1(Math.abs(a.weightChange))).append(" kg，节奏很好，继续保持。\n");
            } else {
                sb.append("- 体重本周保持稳定。\n");
            }
        } else {
            sb.append("- 暂无体重记录。\n");
        }
        double waterAvg = a.water.getWeekAvgMl();
        sb.append("- 本周饮水日均 ").append(fmt(waterAvg)).append(" ml");
        sb.append(waterAvg < 1400 ? "，低于建议量，记得随身带个水杯。" : "，补水情况不错。");
        sb.append("\n\n");

        sb.append("## 下周建议\n\n");
        if (a.recordDays == 0) {
            sb.append("- 试着记录 2～3 天的饮食，先建立习惯，再谈控制。\n");
        } else if (a.targetCal > 0 && a.avgCal > a.targetCal) {
            sb.append("- 日均热量略高于目标，可适当减少精制主食与油炸食物。\n");
        } else {
            sb.append("- 热量控制得不错，继续保持规律三餐。\n");
        }
        if (a.recordDays > 0 && a.targetPro > 0 && a.avgPro < a.targetPro) {
            sb.append("- 蛋白质稍显不足，可增加蛋、奶、豆制品或瘦肉。\n");
        }
        if (waterAvg < 1400) {
            sb.append("- 每天再多喝几杯水，目标 ").append(fmt(a.water.getTargetMl())).append(" ml。\n");
        }
        sb.append("- 保持记录，数据越完整，报告越懂你。\n");
        return sb.toString();
    }

    private static double nz(Double v) {
        return v == null ? 0 : v;
    }

    private static double round1(double v) {
        return Math.round(v * 10) / 10.0;
    }

    private static String fmt(double v) {
        return String.format(Locale.ROOT, "%.0f", v);
    }

    private static String fmt1(double v) {
        return String.format(Locale.ROOT, "%.1f", v);
    }

    private static class Agg {
        LocalDate start;
        LocalDate end;
        int recordDays;
        int totalItems;
        double avgCal;
        double avgPro;
        double avgCarbs;
        double avgFat;
        double targetCal;
        double targetPro;
        double targetCarbs;
        double targetFat;
        double weightChange;
        boolean hasWeight;
        WaterStatsDto water;
        String healthGoal;
    }
}