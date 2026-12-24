package com.nutriai.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.annotation.PostConstruct;
import lombok.extern.slf4j.Slf4j;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Service;

import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@Slf4j
@Service
public class RagService {

    private final ObjectMapper objectMapper;

    private List<GuidelineEntry> guidelines = List.of();
    private List<FoodEntry> foodDb = List.of();

    private static final int TOP_K_GUIDELINES = 3;
    private static final int TOP_K_FOODS = 5;

    public RagService(ObjectMapper objectMapper) {
        this.objectMapper = objectMapper;
    }

    @PostConstruct
    void init() {
        loadGuidelines();
        loadFoodDb();
        log.info("[RAG] Loaded: {} guidelines, {} foods", guidelines.size(), foodDb.size());
    }

    private void loadGuidelines() {
        try (InputStream is = new ClassPathResource("rag/dietary_guidelines.json").getInputStream()) {
            String json = new String(is.readAllBytes(), StandardCharsets.UTF_8);
            guidelines = objectMapper.readValue(json, new TypeReference<List<GuidelineEntry>>() {});
        } catch (Exception e) {
            log.error("[RAG] Guidelines load failed: {}", e.getMessage());
        }
    }

    private void loadFoodDb() {
        try (InputStream is = new ClassPathResource("rag/food_nutrition.json").getInputStream()) {
            String json = new String(is.readAllBytes(), StandardCharsets.UTF_8);
            foodDb = objectMapper.readValue(json, new TypeReference<List<FoodEntry>>() {});
        } catch (Exception e) {
            log.error("[RAG] Food DB load failed: {}", e.getMessage());
        }
    }

    public String retrieveGuidelines(String query) {
        if (guidelines.isEmpty() || query == null || query.isBlank()) return "";
        List<GuidelineEntry> scored = new ArrayList<>(guidelines);
        scored.sort((a, b) -> Double.compare(score(b, query), score(a, query)));
        StringBuilder sb = new StringBuilder();
        int count = 0;
        for (GuidelineEntry g : scored) {
            double s = score(g, query);
            if (s <= 0) break;
            sb.append("[").append(g.title).append("] ").append(g.content).append("\n");
            count++;
            if (count >= TOP_K_GUIDELINES) break;
        }
        return sb.toString();
    }

    public String retrieveFoods(String query) {
        if (foodDb.isEmpty() || query == null || query.isBlank()) return "";
        List<FoodEntry> scored = new ArrayList<>(foodDb);
        scored.sort((a, b) -> Double.compare(score(b, query), score(a, query)));
        StringBuilder sb = new StringBuilder();
        int count = 0;
        for (FoodEntry f : scored) {
            double s = score(f, query);
            if (s <= 0) break;
            sb.append(formatFood(f));
            count++;
            if (count >= TOP_K_FOODS) break;
        }
        return sb.toString();
    }

    public FoodEntry lookupFood(String foodName) {
        if (foodDb.isEmpty() || foodName == null) return null;
        String lower = foodName.toLowerCase().trim();
        if (lower.isEmpty()) return null;

        // 1) 名称精确命中
        for (FoodEntry f : foodDb) {
            if (f.name == null) continue;
            if (f.name.equalsIgnoreCase(lower)) return f;
        }
        // 2) 名称包含：取最长命中；但「牛肉面/鸡蛋饼」这类复合菜名不能只认主料
        FoodEntry best = null;
        int bestLen = 0;
        for (FoodEntry f : foodDb) {
            if (f.name == null || f.name.isBlank()) continue;
            if (lower.contains(f.name.toLowerCase()) && f.name.length() > bestLen) {
                best = f;
                bestLen = f.name.length();
            }
        }
        if (best != null && !hasDishNoun(lower, best.name)) return best;

        // 3) 别名：先精确，再包含
        for (FoodEntry f : foodDb) {
            if (f.aliases == null) continue;
            for (String alias : f.aliases) {
                if (alias != null && alias.equalsIgnoreCase(lower)) return f;
            }
        }
        best = null;
        bestLen = 0;
        for (FoodEntry f : foodDb) {
            if (f.aliases == null) continue;
            for (String alias : f.aliases) {
                if (alias == null || alias.isBlank()) continue;
                if (lower.contains(alias.toLowerCase()) && alias.length() > bestLen) {
                    best = f;
                    bestLen = alias.length();
                }
            }
        }
        if (best != null && !hasDishNoun(lower, best.name)) return best;
        return null;
    }

    /** 复合菜名（牛肉面、鸡蛋饼、牛奶燕麦粥…）残留了菜式词时，交给 AI 估算，避免只按主料记热量 */
    private boolean hasDishNoun(String query, String matchedName) {
        String residual = matchedName == null ? query : query.replace(matchedName, "");
        for (String noun : new String[]{"面", "饭", "汤", "粥", "饼", "粉", "馒头", "包子", "饺", "卷", "糕",
                "派", "堡", "沙拉", "汁", "酱", "炒", "拌", "烤", "红烧", "卤", "火锅", "卷饼", "三明治"}) {
            if (residual.contains(noun)) return true;
        }
        return false;
    }

    public List<FoodEntry> lookupFoods(List<String> names) {
        if (names == null || names.isEmpty()) return List.of();
        return names.stream()
                .map(this::lookupFood)
                .filter(Objects::nonNull)
                .distinct()
                .toList();
    }

    public String buildInjectedContext(String userQuery) {
        if (userQuery == null || userQuery.isBlank()) return "";
        StringBuilder sb = new StringBuilder();

        String foodInfo = retrieveFoods(userQuery);
        if (!foodInfo.isBlank()) {
            sb.append("\n=== Food Nutrition Data (authoritative, do not fabricate) ===\n");
            sb.append(foodInfo);
        }

        String guidelineInfo = retrieveGuidelines(userQuery);
        if (!guidelineInfo.isBlank()) {
            sb.append("\n=== Dietary Guidelines (cite source when referencing) ===\n");
            sb.append(guidelineInfo);
        }

        return sb.toString();
    }

    public String buildFoodRecognitionHint(String description) {
        String foodInfo = retrieveFoods(description);
        if (foodInfo.isBlank()) return "";
        return "\n=== Authoritative food data (per 100g), estimate proportionally ===\n" + foodInfo
                + "\nCalculate actual intake proportionally based on the serving size described by user.\n";
    }

    /**
     * Try to recognize food from local DB and compute nutrition scaled to actual serving size.
     * Returns a Map on hit, null on miss.
     * Map keys: foodName, mealType, calories, proteinGrams, carbsGrams, fatGrams, servingSize, source
     */
    public Map<String, Object> tryLocalRecognize(String description) {
        if (description == null || description.isBlank()) return null;

        // 份量可以出现在句子任何位置：「午餐吃了 200g 鸡胸肉」也要按 200g 算
        Matcher qm = QTY_UNIT.matcher(description);
        String quantityText = null;
        String unit = null;
        String foodPart = description.trim();
        if (qm.find()) {
            quantityText = qm.group(1);
            unit = qm.group(2);
            foodPart = (description.substring(0, qm.start()) + " " + description.substring(qm.end())).trim();
        }

        FoodEntry entry = lookupFood(stripFoodNoise(foodPart));
        if (entry == null) entry = lookupFood(foodPart);
        if (entry == null) entry = lookupFood(description);
        if (entry == null) return null;

        double gramEquivalent = quantityText != null ? gramsFor(quantityText, unit, entry) : 100.0;
        String meal = extractMealType(description);
        if (meal == null) meal = guessMealType(entry);

        double ratio = gramEquivalent / 100.0;
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("foodName", entry.name);
        result.put("mealType", meal);
        result.put("calories", round2(entry.per100g.getOrDefault("calories", 0.0) * ratio));
        result.put("proteinGrams", round2(entry.per100g.getOrDefault("protein", 0.0) * ratio));
        result.put("carbsGrams", round2(entry.per100g.getOrDefault("carbs", 0.0) * ratio));
        result.put("fatGrams", round2(entry.per100g.getOrDefault("fat", 0.0) * ratio));
        result.put("servingSize", gramEquivalent);
        result.put("source", "local-db");
        return result;
    }

    /** 数量 + 单位：支持 200g / 0.5kg / 两个 / 半碗 / 250ml */
    private static final Pattern QTY_UNIT = Pattern.compile(
            "(\\d+(?:\\.\\d+)?|[一二两三四五六七八九十]+|半)\\s*"
                    + "(kg|公斤|千克|g|克|ml|毫升|cc|升|l|L|斤|两|个|只|颗|份|碗|盘|杯|勺|瓶|盒|袋|片|根|条)");

    /** 常见食物的单件克重（库中只有每 100g 数据，缺「一个/一根」这类重量） */
    private static final Map<String, Map<String, Double>> UNIT_GRAM_OVERRIDE = Map.ofEntries(
            Map.entry("鸡蛋", Map.of("个", 50.0, "只", 50.0, "颗", 50.0)),
            Map.entry("香蕉", Map.of("根", 120.0, "个", 120.0, "只", 120.0)),
            Map.entry("苹果", Map.of("个", 200.0, "只", 200.0)),
            Map.entry("橙子", Map.of("个", 180.0, "只", 180.0)),
            Map.entry("玉米", Map.of("根", 200.0, "个", 200.0)),
            Map.entry("红薯", Map.of("个", 200.0, "根", 200.0)),
            Map.entry("馒头", Map.of("个", 100.0)),
            Map.entry("包子", Map.of("个", 100.0)),
            Map.entry("饺子", Map.of("个", 20.0, "只", 20.0)),
            Map.entry("全麦面包", Map.of("片", 35.0)),
            Map.entry("牛奶（全脂）", Map.of("杯", 250.0, "盒", 250.0, "瓶", 500.0, "袋", 200.0)),
            Map.entry("牛奶（低脂）", Map.of("杯", 250.0, "盒", 250.0, "瓶", 500.0, "袋", 200.0)),
            Map.entry("酸奶（原味）", Map.of("杯", 150.0, "盒", 150.0)),
            Map.entry("豆腐", Map.of("块", 200.0)),
            Map.entry("三文鱼", Map.of("块", 150.0, "片", 30.0)),
            Map.entry("鸡胸肉", Map.of("块", 200.0, "片", 50.0))
    );

    private double gramsFor(String quantityText, String unit, FoodEntry entry) {
        double qty = parseQuantity(quantityText);
        if (!(qty > 0)) qty = 1;
        Map<String, Double> override = entry == null ? null : UNIT_GRAM_OVERRIDE.get(entry.name);
        if (override != null && override.containsKey(unit)) return qty * override.get(unit);
        return toGram(qty, unit);
    }

    private double parseQuantity(String text) {
        if (text == null) return 0;
        String t = text.trim();
        if ("半".equals(t)) return 0.5;
        if (t.matches("\\d+(\\.\\d+)?")) {
            try { return Double.parseDouble(t); } catch (NumberFormatException e) { return 0; }
        }
        // 中文数字：一 二 两 三 … 十，两两组合的「十一」「二十」也覆盖
        String digits = "零一二三四五六七八九";
        if (t.startsWith("十")) t = "一" + t;
        int idx = t.indexOf('十');
        if (idx > 0) {
            int high = "两".equals(t.substring(idx - 1, idx)) ? 2 : digits.indexOf(t.charAt(idx - 1));
            int low = idx + 1 < t.length() ? digits.indexOf(t.charAt(idx + 1)) : 0;
            if (high > 0 && low >= 0) return high * 10 + low;
        }
        int v = "两".equals(t) ? 2 : (t.length() == 1 ? digits.indexOf(t.charAt(0)) : -1);
        return v > 0 ? v : 0;
    }

    /** 去掉餐次、时间、动词等噪音，只留食物名，便于命中食物库 */
    private String stripFoodNoise(String s) {
        if (s == null) return "";
        String t = s
                .replaceAll("(早餐|早饭|早上|早晨|上午|午餐|午饭|中餐|中午|晚餐|晚饭|晚上|夜里|加餐|夜宵|宵夜|今天|今日|昨天|昨日|前天|刚刚|刚才|我)", " ")
                .replaceAll("(吃掉|吃了|吃点|吃|喝了|喝掉|喝完|喝|来了|来|大概|大约|差不多|左右|一共|总共|又|还)", " ")
                .replaceAll("[，,。.、；;！!？?~～]+", " ")
                .replaceAll("\\s+", " ")
                .trim();
        return t.isEmpty() ? s.trim() : t;
    }

    private String extractMealType(String text) {
        if (text == null) return null;
        if (text.contains("早餐") || text.contains("早饭") || text.contains("早上")) return "早餐";
        if (text.contains("午餐") || text.contains("午饭") || text.contains("中餐") || text.contains("中午")) return "午餐";
        if (text.contains("晚餐") || text.contains("晚饭") || text.contains("晚上")) return "晚餐";
        if (text.contains("加餐") || text.contains("夜宵") || text.contains("宵夜")) return "加餐";
        return null;
    }

    private double toGram(double qty, String unit) {
        return switch (unit) {
            case "kg", "\u516C\u65A4", "\u5343\u514B" -> qty * 1000;
            case "\u65A4" -> qty * 500;
            case "\u4E24" -> qty * 50;
            case "ml", "\u6BEB\u5347", "cc" -> qty;
            case "\u5347", "l", "L" -> qty * 1000;
            case "\u4E2A", "\u53EA", "\u9897" -> qty * 100;
            case "\u4EFD" -> qty * 200;
            case "\u7897", "\u7897\u996D" -> qty * 250;
            case "\u76D8" -> qty * 300;
            case "\u676F" -> qty * 250;
            case "\u52FA" -> qty * 10;
            case "\u74F6" -> qty * 500;
            case "\u76D2" -> qty * 250;
            case "\u888B" -> qty * 100;
            case "\u7247" -> qty * 20;
            case "\u6839", "\u6761" -> qty * 100;
            default -> qty;
        };
    }

    private String guessMealType(FoodEntry f) {
        String cat = f.category;
        if (cat == null) return "加餐";
        return switch (cat) {
            case "\u4E3B\u98DF" -> "午餐";
            case "\u8089\u7C7B", "\u8C46\u5236\u54C1", "\u5BB6\u5E38\u83DC" -> "午餐";
            case "\u852C\u83DC", "\u6C34\u679C" -> "加餐";
            case "\u4E73\u5236\u54C1" -> "早餐";
            case "\u575A\u679C" -> "加餐";
            default -> "加餐";
        };
    }

    private double round2(double v) {
        return Math.round(v * 10) / 10.0;
    }

    // 口语词 → 规范主题词：把用户口语对齐到指南/食物库的规范表述，提升中文召回
    private static final Map<String, String> SYNONYMS = Map.ofEntries(
            Map.entry("减肥", "减脂"), Map.entry("瘦身", "减脂"), Map.entry("变瘦", "减脂"),
            Map.entry("增重", "增重"), Map.entry("增肥", "增重"), Map.entry("长肉", "增重"),
            Map.entry("偏瘦", "增重"), Map.entry("太瘦", "增重"),
            Map.entry("控糖", "糖尿病"), Map.entry("降糖", "糖尿病"), Map.entry("血糖高", "糖尿病"),
            Map.entry("糖尿病", "糖尿病"), Map.entry("血糖", "糖尿病"),
            Map.entry("喝水", "饮水"), Map.entry("补水", "饮水"),
            Map.entry("补钙", "钙"), Map.entry("缺钙", "钙"), Map.entry("骨质", "钙"),
            Map.entry("补铁", "铁"), Map.entry("缺铁", "铁"), Map.entry("贫血", "铁"),
            Map.entry("补蛋白", "蛋白质"), Map.entry("胆固醇", "高血脂"), Map.entry("血脂", "高血脂"),
            Map.entry("痛风", "高尿酸"), Map.entry("尿酸", "高尿酸"), Map.entry("降尿酸", "高尿酸"),
            Map.entry("吃素", "素食"), Map.entry("素食", "素食"),
            Map.entry("断食", "轻断食"), Map.entry("轻断食", "轻断食"),
            Map.entry("便秘", "膳食纤维"), Map.entry("高血压", "低盐"), Map.entry("降血压", "低盐"),
            Map.entry("清淡", "少盐"), Map.entry("控油", "少油")
    );

    private double score(GuidelineEntry g, String query) {
        String title = g.title == null ? "" : g.title;
        String category = g.category == null ? "" : g.category;
        String content = g.content == null ? "" : g.content;
        double score = 0;

        for (Map.Entry<String, String> e : SYNONYMS.entrySet()) {
            if (!query.contains(e.getKey())) continue;
            String norm = e.getValue();
            if (title.contains(norm) || category.contains(norm)) score += 3;
            else if (content.contains(norm)) score += 1.5;
        }
        if (!category.isBlank() && query.contains(category)) score += 2;
        score += keywordHits(title, query);
        return score;
    }

    private double score(FoodEntry f, String query) {
        String name = f.name == null ? "" : f.name;
        String category = f.category == null ? "" : f.category;
        double score = 0;

        if (!name.isBlank() && query.contains(name)) score += 4;
        else if (query.length() >= 2 && !name.isBlank() && name.contains(query)) score += 2.5;

        if (f.aliases != null) {
            for (String a : f.aliases) {
                if (a.isBlank()) continue;
                if (query.contains(a)) score += 3;
                else if (query.length() >= 2 && a.contains(query)) score += 2;
            }
        }
        if (!category.isBlank() && query.contains(category)) score += 2;
        score += keywordHits(name, query);
        return score;
    }

    /** 统计 doc 中有多少个 2-4 字中文片段出现在 query 里（子串匹配，替代失效的中文分词） */
    private double keywordHits(String doc, String query) {
        double hit = 0;
        Set<String> seen = new HashSet<>();
        for (String seg : segments(doc)) {
            if (seg.length() < 2 || seg.length() > 4) continue;
            if (seen.add(seg) && query.contains(seg)) hit += 1;
        }
        return hit;
    }

    private Set<String> segments(String text) {
        Set<String> segs = new HashSet<>();
        if (text == null || text.isBlank()) return segs;
        for (String part : text.split("[^\\p{L}\\p{N}]+")) {
            if (part.length() < 2) continue;
            for (int len = 2; len <= Math.min(4, part.length()); len++) {
                for (int i = 0; i + len <= part.length(); i++) {
                    segs.add(part.substring(i, i + len));
                }
            }
        }
        return segs;
    }

    private String formatFood(FoodEntry f) {
        return String.format("- %s (100g): cal%.0f, pro%.1fg, carb%.1fg, fat%.1fg, fiber%.1fg\n",
                f.name, f.per100g.get("calories"), f.per100g.get("protein"),
                f.per100g.get("carbs"), f.per100g.get("fat"), f.per100g.get("fiber"));
    }

    // --- JSON mapping classes ---

    public static class GuidelineEntry {
        public String id;
        public String category;
        public String title;
        public String content;
    }

    public static class FoodEntry {
        public String name;
        public List<String> aliases = List.of();
        public Map<String, Double> per100g = Map.of();
        public String category;

        @Override
        public boolean equals(Object o) {
            if (this == o) return true;
            if (!(o instanceof FoodEntry that)) return false;
            return Objects.equals(name, that.name);
        }

        @Override
        public int hashCode() {
            return Objects.hash(name);
        }
    }
}