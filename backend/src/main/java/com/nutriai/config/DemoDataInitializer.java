package com.nutriai.config;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.nutriai.dto.RecommendationResponse;
import com.nutriai.dto.UserProfileRequest;
import com.nutriai.entity.FavoriteRecipe;
import com.nutriai.entity.FoodDiary;
import com.nutriai.entity.FoodPreference;
import com.nutriai.entity.FridgeItem;
import com.nutriai.entity.RecipeBook;
import com.nutriai.entity.RecommendationRecord;
import com.nutriai.entity.User;
import com.nutriai.entity.UserAiPersona;
import com.nutriai.entity.UserProfile;
import com.nutriai.entity.WaterIntake;
import com.nutriai.entity.WeightRecord;
import com.nutriai.repository.FavoriteRecipeRepository;
import com.nutriai.repository.FoodDiaryRepository;
import com.nutriai.repository.FoodPreferenceRepository;
import com.nutriai.repository.FridgeRepository;
import com.nutriai.repository.RecipeBookRepository;
import com.nutriai.repository.RecommendationRecordRepository;
import com.nutriai.repository.UserAiPersonaRepository;
import com.nutriai.repository.UserProfileRepository;
import com.nutriai.repository.UserRepository;
import com.nutriai.repository.WaterIntakeRepository;
import com.nutriai.repository.WeightRecordRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.List;

/**
 * 演示数据：首次启动且数据库中没有 demo2026 时，
 * 自动创建演示账号（含画像、近 3 天饮食、体重记录），方便直接体验。
 * 可通过 nutriai.demo-data.enabled=false 关闭。
 */
@Slf4j
@Component
@RequiredArgsConstructor
@ConditionalOnProperty(prefix = "nutriai.demo-data", name = "enabled", havingValue = "true", matchIfMissing = true)
public class DemoDataInitializer implements ApplicationRunner {

    public static final String DEMO_USERNAME = "demo2026";
    public static final String DEMO_PASSWORD = "NutriAI@123";

    /** 截图演示账号：普通中国用户画像，密码 123456，方便演示时快速登录 */
    public static final String SCREENSHOT_USERNAME = "zhangsan";
    public static final String SCREENSHOT_PASSWORD = "123456";

    /** 简单演示账号：内容充实一个月，账号密码简单明确 */
    public static final String SIMPLE_DEMO_USERNAME = "demo";
    public static final String SIMPLE_DEMO_PASSWORD = "demo123";

    private final UserRepository userRepository;
    private final UserProfileRepository profileRepository;
    private final FoodDiaryRepository foodDiaryRepository;
    private final WeightRecordRepository weightRecordRepository;
    private final WaterIntakeRepository waterIntakeRepository;
    private final FoodPreferenceRepository foodPreferenceRepository;
    private final FridgeRepository fridgeRepository;
    private final UserAiPersonaRepository userAiPersonaRepository;
    private final FavoriteRecipeRepository favoriteRecipeRepository;
    private final RecipeBookRepository recipeBookRepository;
    private final RecommendationRecordRepository recommendationRecordRepository;
    private final PasswordEncoder passwordEncoder;
    private final NutriAiProperties properties;
    private final ObjectMapper objectMapper;

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        if (!properties.getDemoData().isEnabled()) {
            return;
        }
        seedDemoIfAbsent();
        seedScreenshotAccountIfAbsent();
        seedZhangsanRichContent();
        seedSimpleDemoIfAbsent();
    }

    private void seedDemoIfAbsent() {
        if (userRepository.existsByUsername(DEMO_USERNAME)) {
            return;
        }
        try {
            seed();
            log.info("已创建演示账号: {} / {}", DEMO_USERNAME, DEMO_PASSWORD);
        } catch (Exception e) {
            log.warn("演示数据初始化失败（不影响正常使用）: {}", e.getMessage());
        }
    }

    private void seedScreenshotAccountIfAbsent() {
        if (userRepository.existsByUsername(SCREENSHOT_USERNAME)) {
            return;
        }
        try {
            seedZhangsan();
            log.info("已创建截图演示账号: {} / {}", SCREENSHOT_USERNAME, SCREENSHOT_PASSWORD);
        } catch (Exception e) {
            log.warn("截图演示账号初始化失败（不影响正常使用）: {}", e.getMessage());
        }
    }

    private void seed() {
        User user = new User(DEMO_USERNAME, "demo2026@nutriai.local",
                passwordEncoder.encode(DEMO_PASSWORD));
        user.setDisplayName("小绿");
        user.setEmailVerified(true);
        user = userRepository.save(user);

        UserProfile profile = new UserProfile();
        profile.setUser(user);
        profile.setGender("MALE");
        profile.setAge(28);
        profile.setHeightCm(175.0);
        profile.setWeightKg(70.0);
        profile.setActivityLevel("MODERATE");
        profile.setHealthGoal("LOSE_WEIGHT");
        profile.setTastePreferencesJson("[\"LIGHT\"]");
        profile.setRegion("华南（广东/广西/海南）");
        profile.setDailyCalorieGoal(2000.0);
        profile.setProteinGoal(80.0);
        profile.setCarbsGoal(250.0);
        profile.setFatGoal(65.0);
        profile.setFoodPreferencesJson("[\"鸡胸肉\",\"西兰花\",\"番茄\"]");
        profile.setFoodAllergiesJson("[\"香菜\"]");
        profileRepository.save(profile);

        LocalDate today = LocalDate.now();
        addDiary(user, today, "BREAKFAST", "燕麦鸡蛋粥", 350.0, 380.0, 18.0, 52.0, 10.0);
        addDiary(user, today, "LUNCH", "加大版鸡胸肉沙拉", 400.0, 620.0, 55.0, 35.0, 22.0);
        addDiary(user, today, "SNACK", "一杯牛奶", 250.0, 150.0, 8.0, 12.0, 8.0);
        addDiary(user, today, "DINNER", "清蒸鲈鱼 + 白灼菜心", 350.0, 420.0, 42.0, 20.0, 18.0);

        addDiary(user, today.minusDays(1), "BREAKFAST", "全麦三明治", 180.0, 320.0, 16.0, 38.0, 11.0);
        addDiary(user, today.minusDays(1), "LUNCH", "牛肉杂粮饭", 450.0, 680.0, 38.0, 78.0, 20.0);
        addDiary(user, today.minusDays(1), "DINNER", "番茄豆腐汤 + 米饭", 400.0, 460.0, 22.0, 58.0, 14.0);

        addDiary(user, today.minusDays(2), "BREAKFAST", "酸奶 + 香蕉", 250.0, 240.0, 9.0, 42.0, 5.0);
        addDiary(user, today.minusDays(2), "LUNCH", "虾仁蔬菜意面", 380.0, 560.0, 32.0, 70.0, 15.0);

        addWeight(user, today.minusDays(14), 72.6, "起点");
        addWeight(user, today.minusDays(10), 72.1, null);
        addWeight(user, today.minusDays(7), 71.5, null);
        addWeight(user, today.minusDays(3), 70.8, null);
        addWeight(user, today, 70.0, "今天");
    }

    /** 普通中国用户「张三」：32 岁上班族、轻度活动、减脂，内容贴近生活便于截图演示 */
    private void seedZhangsan() {
        User user = new User(SCREENSHOT_USERNAME, "zhangsan@nutriai.local",
                passwordEncoder.encode(SCREENSHOT_PASSWORD));
        user.setDisplayName("张三");
        user.setEmailVerified(true);
        user = userRepository.save(user);

        UserProfile profile = new UserProfile();
        profile.setUser(user);
        profile.setGender("MALE");
        profile.setAge(32);
        profile.setHeightCm(172.0);
        profile.setWeightKg(78.0);
        profile.setActivityLevel("LIGHT");
        profile.setHealthGoal("LOSE_WEIGHT");
        profile.setTastePreferencesJson("[\"SPICY\",\"SALTY\"]");
        profile.setRegion("华东（上海/江苏/浙江）");
        profile.setDailyCalorieGoal(2000.0);
        profile.setProteinGoal(95.0);
        profile.setCarbsGoal(220.0);
        profile.setFatGoal(60.0);
        profile.setFoodPreferencesJson("[\"米饭\",\"面条\",\"番茄炒蛋\",\"青椒肉丝\",\"红烧肉\",\"饺子\",\"苹果\"]");
        profile.setFoodAllergiesJson("[\"虾\",\"蟹\"]");
        profile.setHealthConditionsJson("[\"轻度脂肪肝\",\"久坐\"]");
        profileRepository.save(profile);

        // 喜欢吃
        addPreference(user, "米饭", "主食", "LIKE");
        addPreference(user, "面条", "主食", "LIKE");
        addPreference(user, "番茄炒蛋", "家常菜", "LIKE");
        addPreference(user, "青椒肉丝", "家常菜", "LIKE");
        addPreference(user, "红烧肉", "肉菜", "LIKE");
        addPreference(user, "饺子", "面点", "LIKE");
        addPreference(user, "苹果", "水果", "LIKE");

        // 不喜欢 / 忌口
        addPreference(user, "香菜", "蔬菜", "DISLIKE");
        addPreference(user, "苦瓜", "蔬菜", "DISLIKE");
        addPreference(user, "折耳根", "蔬菜", "DISLIKE");

        // 冰箱里有
        addFridge(user, "鸡蛋", "个", 10, LocalDate.now().plusDays(14));
        addFridge(user, "番茄", "个", 3, LocalDate.now().plusDays(5));
        addFridge(user, "青菜", "把", 1, LocalDate.now().plusDays(3));
        addFridge(user, "鸡胸肉", "g", 500, LocalDate.now().plusDays(4));
        addFridge(user, "土豆", "个", 3, LocalDate.now().plusDays(20));
        addFridge(user, "牛奶", "盒", 1, LocalDate.now().plusDays(10));
        addFridge(user, "青椒", "个", 3, LocalDate.now().plusDays(6));

        // AI 角色设定
        addPersona(user, "叫我小张");
        addPersona(user, "回复口语化一点");
        addPersona(user, "推荐快手家常菜");

        // 近 3 天饮食（典型中式三餐）
        LocalDate today = LocalDate.now();
        addDiary(user, today, "BREAKFAST", "豆浆 + 油条", 300.0, 380.0, 12.0, 48.0, 16.0);
        addDiary(user, today, "LUNCH", "米饭 + 青椒肉丝 + 番茄蛋汤", 520.0, 720.0, 30.0, 88.0, 24.0);
        addDiary(user, today, "SNACK", "一个苹果", 200.0, 104.0, 0.5, 28.0, 0.3);
        addDiary(user, today, "DINNER", "米饭 + 清炒时蔬 + 红烧鸡块", 480.0, 680.0, 40.0, 72.0, 22.0);

        addDiary(user, today.minusDays(1), "BREAKFAST", "小米粥 + 水煮蛋", 300.0, 260.0, 14.0, 40.0, 6.0);
        addDiary(user, today.minusDays(1), "LUNCH", "牛肉面", 550.0, 640.0, 34.0, 82.0, 18.0);
        addDiary(user, today.minusDays(1), "DINNER", "米饭 + 番茄炒蛋 + 蒜蓉青菜", 460.0, 560.0, 24.0, 66.0, 20.0);

        addDiary(user, today.minusDays(2), "BREAKFAST", "肉包子 + 豆浆", 280.0, 360.0, 14.0, 46.0, 12.0);
        addDiary(user, today.minusDays(2), "LUNCH", "米饭 + 红烧肉 + 炒青菜", 520.0, 780.0, 30.0, 70.0, 40.0);
        addDiary(user, today.minusDays(2), "DINNER", "韭菜猪肉饺子", 400.0, 560.0, 24.0, 70.0, 18.0);

        // 体重趋势：近一个月从 81kg 减到 78kg
        addWeight(user, today.minusDays(30), 81.0, "开始记录");
        addWeight(user, today.minusDays(22), 80.4, null);
        addWeight(user, today.minusDays(15), 79.8, null);
        addWeight(user, today.minusDays(8), 79.0, null);
        addWeight(user, today.minusDays(3), 78.3, null);
        addWeight(user, today, 78.0, "今天");
    }

    /** 为截图演示账号「张三」补齐收藏、食谱本、历史记录，便于完整演示各功能模块 */
    private void seedZhangsanRichContent() {
        User user = userRepository.findByUsername(SCREENSHOT_USERNAME).orElse(null);
        if (user == null) {
            return;
        }
        // 以“历史记录是否已存在”作为是否补齐过的判断标志
        if (recommendationRecordRepository.countByUserId(user.getId()) > 0) {
            return;
        }
        try {
            seedFavorites(user);
            seedRecipeBook(user);
            seedHistory(user);
            log.info("已为演示账号 {} 补齐收藏/食谱本/历史记录", SCREENSHOT_USERNAME);
        } catch (Exception e) {
            log.warn("演示账号内容补齐失败（不影响正常使用）: {}", e.getMessage());
        }
    }

    private void seedFavorites(User user) throws JsonProcessingException {
        addFavorite(user, buildRecipe("番茄炖牛腩", "酸甜开胃，牛腩软烂，减脂期补充优质蛋白的家常炖菜",
                List.of("牛腩 300g", "番茄 3 个", "洋葱 半个", "姜 3 片", "生抽 1 勺", "盐 少许", "香葱 1 根"),
                List.of("牛腩切块，冷水下锅焯水去血沫", "番茄顶部划十字，开水烫后去皮切块", "洋葱切丝，姜切片",
                        "热锅少油，下姜片洋葱炒香", "下番茄块炒出汤汁", "加入牛腩，加开水没过食材",
                        "小火炖 1.5 小时至软烂", "加生抽和盐调味，撒葱花即可"),
                420, 35, 16, 24, "90 分钟", "中等", List.of("高蛋白", "家常菜", "炖菜")));
        addFavorite(user, buildRecipe("青椒鸡胸肉丝", "低脂高蛋白的快手菜，青椒爽脆，适合带饭",
                List.of("鸡胸肉 200g", "青椒 2 个", "姜 2 片", "料酒 1 勺", "生抽 1 勺", "淀粉 半勺", "盐 少许"),
                List.of("鸡胸肉切丝，加料酒、淀粉抓匀腌制 10 分钟", "青椒去籽切丝，姜切丝",
                        "热锅少油，下姜丝爆香", "下鸡胸肉丝快速滑炒至变色", "下青椒丝大火翻炒 1 分钟", "加生抽和盐调味即可"),
                260, 32, 10, 9, "15 分钟", "简单", List.of("低脂", "高蛋白", "快手菜")));
        addFavorite(user, buildRecipe("香菇滑鸡", "鸡肉嫩滑，香菇鲜香，少油少盐的清淡蛋白菜",
                List.of("鸡腿肉 250g", "鲜香菇 6 朵", "姜 3 片", "料酒 1 勺", "生抽 1 勺", "蚝油 半勺", "小葱 1 根"),
                List.of("鸡腿肉去骨切块，加料酒、生抽腌制 15 分钟", "香菇洗净切片", "热锅少油，下姜片爆香",
                        "下鸡块翻炒至表面变色", "下香菇片翻炒 2 分钟", "加蚝油和少量清水焖 5 分钟", "撒葱花出锅"),
                320, 30, 8, 18, "25 分钟", "简单", List.of("高蛋白", "清淡", "家常菜")));
    }

    private void seedRecipeBook(User user) {
        addRecipeBook(user, "燕麦香蕉牛奶杯", "五分钟搞定的高纤早餐，饱腹感强", "breakfast",
                "即食燕麦 40g\n香蕉 1 根\n纯牛奶 250ml\n蓝莓 一小把",
                "燕麦倒入杯中\n加入牛奶浸泡 5 分钟\n香蕉切片铺在上面\n撒上蓝莓即可",
                380, 14, 60, 9, "早餐,高纤,快手");
        addRecipeBook(user, "青椒鸡胸肉丝", "低脂高蛋白快手菜，适合午餐带饭", "lunch",
                "鸡胸肉 200g\n青椒 2 个\n姜 2 片\n料酒 1 勺\n生抽 1 勺\n淀粉 半勺\n盐 少许",
                "鸡胸肉切丝，加料酒、淀粉抓匀腌制 10 分钟\n青椒去籽切丝\n热锅少油，下姜丝爆香\n下鸡胸肉丝滑炒至变色\n下青椒丝大火翻炒 1 分钟\n加生抽和盐调味即可",
                260, 32, 10, 9, "午餐,低脂,高蛋白");
        addRecipeBook(user, "番茄炖牛腩", "酸甜开胃的家常炖菜，晚餐补充蛋白", "dinner",
                "牛腩 300g\n番茄 3 个\n洋葱 半个\n姜 3 片\n生抽 1 勺\n盐 少许\n香葱 1 根",
                "牛腩切块焯水去血沫\n番茄去皮切块，洋葱切丝\n热锅少油炒香洋葱和姜\n下番茄炒出汁，加入牛腩\n加开水没过食材\n小火炖 1.5 小时\n调味撒葱花即可",
                420, 35, 16, 24, "晚餐,高蛋白,炖菜");
        addRecipeBook(user, "苹果酸奶杯", "下午加餐的清爽选择，低脂有饱腹感", "snack",
                "无糖酸奶 150g\n苹果 半个\n坚果碎 10g",
                "苹果切小丁\n与酸奶拌匀\n撒上坚果碎即可",
                180, 8, 22, 7, "加餐,低脂,水果");
    }

    private void seedHistory(User user) throws JsonProcessingException {
        UserProfileRequest profile = buildZhangsanProfile();

        RecommendationResponse.RecipeDto beef = buildRecipe("番茄炖牛腩", "酸甜开胃，牛腩软烂，减脂期补充优质蛋白的家常炖菜",
                List.of("牛腩 300g", "番茄 3 个", "洋葱 半个", "姜 3 片", "生抽 1 勺", "盐 少许", "香葱 1 根"),
                List.of("牛腩切块，冷水下锅焯水去血沫", "番茄顶部划十字，开水烫后去皮切块", "洋葱切丝，姜切片",
                        "热锅少油，下姜片洋葱炒香", "下番茄块炒出汤汁", "加入牛腩，加开水没过食材",
                        "小火炖 1.5 小时至软烂", "加生抽和盐调味，撒葱花即可"),
                420, 35, 16, 24, "90 分钟", "中等", List.of("高蛋白", "家常菜", "炖菜"));
        RecommendationResponse.RecipeDto chicken = buildRecipe("青椒鸡胸肉丝", "低脂高蛋白的快手菜，青椒爽脆，适合带饭",
                List.of("鸡胸肉 200g", "青椒 2 个", "姜 2 片", "料酒 1 勺", "生抽 1 勺", "淀粉 半勺", "盐 少许"),
                List.of("鸡胸肉切丝，加料酒、淀粉抓匀腌制 10 分钟", "青椒去籽切丝，姜切丝",
                        "热锅少油，下姜丝爆香", "下鸡胸肉丝快速滑炒至变色", "下青椒丝大火翻炒 1 分钟", "加生抽和盐调味即可"),
                260, 32, 10, 9, "15 分钟", "简单", List.of("低脂", "高蛋白", "快手菜"));
        RecommendationResponse.RecipeDto mushroom = buildRecipe("香菇滑鸡", "鸡肉嫩滑，香菇鲜香，少油少盐的清淡蛋白菜",
                List.of("鸡腿肉 250g", "鲜香菇 6 朵", "姜 3 片", "料酒 1 勺", "生抽 1 勺", "蚝油 半勺", "小葱 1 根"),
                List.of("鸡腿肉去骨切块，加料酒、生抽腌制 15 分钟", "香菇洗净切片", "热锅少油，下姜片爆香",
                        "下鸡块翻炒至表面变色", "下香菇片翻炒 2 分钟", "加蚝油和少量清水焖 5 分钟", "撒葱花出锅"),
                320, 30, 8, 18, "25 分钟", "简单", List.of("高蛋白", "清淡", "家常菜"));

        addHistory(user, profile,
                "根据你的身高 172cm、体重 78kg 和久坐的生活方式，建议每日摄入约 1800 kcal，配合高蛋白低脂饮食稳步减脂。",
                List.of(beef, chicken),
                List.of("三餐定时，避免宵夜", "每天步行 8000 步以上", "多喝水，少喝含糖饮料"));

        addHistory(user, profile,
                "针对上班族中午带饭的需求，推荐几道 30 分钟内出锅的快手家常菜，低油低盐。",
                List.of(mushroom, chicken),
                List.of("周末可以一次性备好一周的鸡胸肉", "带饭注意蛋白质与蔬菜搭配", "主食粗细搭配更扛饿"));
    }

    private UserProfileRequest buildZhangsanProfile() {
        UserProfileRequest profile = new UserProfileRequest();
        profile.setGender(UserProfileRequest.Gender.MALE);
        profile.setAge(32);
        profile.setHeightCm(172.0);
        profile.setWeightKg(78.0);
        profile.setActivityLevel(UserProfileRequest.ActivityLevel.LIGHT);
        profile.setHealthGoal(UserProfileRequest.HealthGoal.LOSE_WEIGHT);
        profile.setFoodPreferences(List.of("米饭", "面条", "番茄炒蛋", "青椒肉丝", "红烧肉", "饺子", "苹果"));
        profile.setFoodAllergies(List.of("虾", "蟹"));
        profile.setTastePreferences(List.of(UserProfileRequest.TastePreference.SPICY, UserProfileRequest.TastePreference.SALTY));
        profile.setRegion("华东（上海/江苏/浙江）");
        profile.setAdditionalNotes(List.of("久坐办公", "轻度脂肪肝"));
        return profile;
    }

    private RecommendationResponse.RecipeDto buildRecipe(String name, String description,
                                                         List<String> ingredients, List<String> steps,
                                                         int calories, int protein, int carbs, int fat,
                                                         String time, String difficulty, List<String> tags) {
        RecommendationResponse.RecipeDto recipe = new RecommendationResponse.RecipeDto();
        recipe.setName(name);
        recipe.setDescription(description);
        recipe.setIngredients(ingredients);
        recipe.setSteps(steps);
        RecommendationResponse.NutritionalInfo nutrition = new RecommendationResponse.NutritionalInfo();
        nutrition.setCalories(calories);
        nutrition.setProtein(protein);
        nutrition.setCarbs(carbs);
        nutrition.setFat(fat);
        recipe.setNutritionalInfo(nutrition);
        recipe.setEstimatedTime(time);
        recipe.setDifficulty(difficulty);
        recipe.setTags(tags);
        return recipe;
    }

    private void addFavorite(User user, RecommendationResponse.RecipeDto recipe) throws JsonProcessingException {
        if (favoriteRecipeRepository.existsByUserIdAndRecipeName(user.getId(), recipe.getName())) {
            return;
        }
        favoriteRecipeRepository.save(new FavoriteRecipe(user, recipe.getName(),
                objectMapper.writeValueAsString(recipe), recipe.getDescription()));
    }

    private void addRecipeBook(User user, String name, String description, String mealType,
                               String ingredientsText, String stepsText,
                               double calories, double protein, double carbs, double fat, String tags) {
        if (recipeBookRepository.existsByUserIdAndName(user.getId(), name)) {
            return;
        }
        RecipeBook recipe = new RecipeBook();
        recipe.setUser(user);
        recipe.setName(name);
        recipe.setDescription(description);
        recipe.setMealType(mealType);
        recipe.setIngredientsText(ingredientsText);
        recipe.setStepsText(stepsText);
        recipe.setCalories(calories);
        recipe.setProteinGrams(protein);
        recipe.setCarbsGrams(carbs);
        recipe.setFatGrams(fat);
        recipe.setTags(tags);
        recipeBookRepository.save(recipe);
    }

    private void addHistory(User user, UserProfileRequest profile,
                            String summary, List<RecommendationResponse.RecipeDto> recipes,
                            List<String> tips) throws JsonProcessingException {
        RecommendationResponse response = new RecommendationResponse();
        response.setSummary(summary);

        RecommendationResponse.NutritionalAdvice advice = new RecommendationResponse.NutritionalAdvice();
        advice.setDailyCalories(1800);
        advice.setProteinGrams(95);
        advice.setCarbsGrams(200);
        advice.setFatGrams(55);
        advice.setBmiCategory("超重（BMI 26.4）");
        advice.setMetabolismNote("基础代谢约 1650 kcal");
        response.setNutritionalAdvice(advice);
        response.setRecipes(recipes);
        response.setGeneralTips(tips);
        response.setAiProvider("mock");
        response.setGeneratedAt(System.currentTimeMillis());

        RecommendationRecord record = new RecommendationRecord();
        record.setUser(user);
        record.setProfileJson(objectMapper.writeValueAsString(profile));
        record.setResponseJson(objectMapper.writeValueAsString(response));
        record.setAiProvider("mock");
        recommendationRecordRepository.save(record);
    }

    private void addPreference(User user, String foodName, String category, String preference) {
        foodPreferenceRepository.save(new FoodPreference(user, foodName, category, preference));
    }

    private void addFridge(User user, String ingredient, String unit, Integer amountGram, LocalDate expiryDate) {
        FridgeItem item = new FridgeItem(user, ingredient);
        item.setUnit(unit);
        item.setAmountGram(amountGram);
        item.setExpiryDate(expiryDate);
        fridgeRepository.save(item);
    }

    private void addPersona(User user, String tagName) {
        UserAiPersona p = new UserAiPersona();
        p.setUserId(user.getId());
        p.setTagName(tagName);
        userAiPersonaRepository.save(p);
    }

    private void addDiary(User user, LocalDate date, String mealType, String name,
                          Double amount, Double calories, Double protein, Double carbs, Double fat) {
        FoodDiary d = new FoodDiary();
        d.setUser(user);
        d.setRecordDate(date);
        d.setMealType(mealType);
        d.setFoodName(name);
        d.setAmountGram(amount);
        d.setCalories(calories);
        d.setProtein(protein);
        d.setCarbs(carbs);
        d.setFat(fat);
        foodDiaryRepository.save(d);
    }

    private void addWeight(User user, LocalDate date, Double kg, String note) {
        WeightRecord r = new WeightRecord();
        r.setUser(user);
        r.setRecordDate(date);
        r.setWeightKg(kg);
        r.setNote(note);
        weightRecordRepository.save(r);
    }

    // ================= 简单演示账号（demo）：一个月完整内容 =================

    private void seedSimpleDemoIfAbsent() {
        if (userRepository.existsByUsername(SIMPLE_DEMO_USERNAME)) {
            return;
        }
        try {
            seedSimpleDemo();
            log.info("已创建简单演示账号: {} / {}", SIMPLE_DEMO_USERNAME, SIMPLE_DEMO_PASSWORD);
        } catch (Exception e) {
            log.warn("简单演示账号初始化失败（不影响正常使用）: {}", e.getMessage());
        }
    }

    /** 26 岁女性上班族：久坐、清淡微辣口味，一个月完整饮食/体重/饮水/收藏/食谱本/推荐历史 */
    private void seedSimpleDemo() throws JsonProcessingException {
        User user = new User(SIMPLE_DEMO_USERNAME, "demo@nutriai.local",
                passwordEncoder.encode(SIMPLE_DEMO_PASSWORD));
        user.setDisplayName("小满");
        user.setEmailVerified(true);
        user = userRepository.save(user);

        UserProfile profile = new UserProfile();
        profile.setUser(user);
        profile.setGender("FEMALE");
        profile.setAge(26);
        profile.setHeightCm(165.0);
        profile.setWeightKg(55.0);
        profile.setActivityLevel("LIGHT");
        profile.setHealthGoal("LOSE_WEIGHT");
        profile.setTastePreferencesJson("[\"LIGHT\",\"SPICY\"]");
        profile.setRegion("西南（四川/重庆/云南）");
        profile.setDailyCalorieGoal(1800.0);
        profile.setProteinGoal(70.0);
        profile.setCarbsGoal(210.0);
        profile.setFatGoal(55.0);
        profile.setFoodPreferencesJson("[\"米饭\",\"番茄\",\"鸡蛋\",\"鸡胸肉\",\"西兰花\",\"豆腐\",\"苹果\",\"酸奶\",\"燕麦\",\"玉米\"]");
        profile.setFoodAllergiesJson("[\"花生\"]");
        profile.setHealthConditionsJson("[\"久坐\",\"睡眠不足\",\"轻度贫血\"]");
        profileRepository.save(profile);

        // 口味偏好
        addPreference(user, "番茄", "蔬菜", "LIKE");
        addPreference(user, "鸡蛋", "蛋类", "LIKE");
        addPreference(user, "西兰花", "蔬菜", "LIKE");
        addPreference(user, "豆腐", "豆制品", "LIKE");
        addPreference(user, "鸡胸肉", "肉菜", "LIKE");
        addPreference(user, "苹果", "水果", "LIKE");
        addPreference(user, "酸奶", "乳制品", "LIKE");
        addPreference(user, "玉米", "主食", "LIKE");
        addPreference(user, "香菜", "蔬菜", "DISLIKE");
        addPreference(user, "苦瓜", "蔬菜", "DISLIKE");
        addPreference(user, "折耳根", "蔬菜", "DISLIKE");
        addPreference(user, "动物内脏", "肉菜", "DISLIKE");

        // 冰箱
        addFridge(user, "鸡蛋", "个", 6, LocalDate.now().plusDays(12));
        addFridge(user, "番茄", "个", 3, LocalDate.now().plusDays(5));
        addFridge(user, "西兰花", "颗", 1, LocalDate.now().plusDays(4));
        addFridge(user, "鸡胸肉", "g", 400, LocalDate.now().plusDays(4));
        addFridge(user, "豆腐", "块", 1, LocalDate.now().plusDays(3));
        addFridge(user, "牛奶", "盒", 2, LocalDate.now().plusDays(9));
        addFridge(user, "苹果", "个", 3, LocalDate.now().plusDays(10));
        addFridge(user, "燕麦", "g", 500, LocalDate.now().plusDays(60));

        // AI 角色
        addPersona(user, "叫我小满");
        addPersona(user, "推荐清淡少油的家常菜");
        addPersona(user, "回复亲切一点");

        seedSimpleWeights(user);
        seedSimpleDiary(user);
        seedSimpleWater(user);
        seedSimpleFavorites(user);
        seedSimpleRecipeBook(user);
        seedSimpleHistory(user);
    }

    /** 近一个月体重：56.5 → 55.0，含正常起伏 */
    private void seedSimpleWeights(User user) {
        LocalDate today = LocalDate.now();
        double[][] data = {
                {29, 56.5}, {26, 56.3}, {23, 56.6}, {20, 56.2},
                {17, 56.0}, {14, 55.9}, {11, 56.1}, {8, 55.7},
                {5, 55.4}, {3, 55.2}, {1, 55.1}, {0, 55.0}
        };
        String[] notes = {"开始记录", null, "周末吃多了", null, null, null, "生理期水肿", null, null, null, null, "今天"};
        for (int i = 0; i < data.length; i++) {
            addWeight(user, today.minusDays((long) data[i][0]), data[i][1], notes[i]);
        }
    }

    private record Meal(String name, double grams, double kcal, double protein, double carbs, double fat) {}

    /** 近 30 天三餐（7 天一轮换，符合工作日重复），每 3 天一次加餐 */
    private void seedSimpleDiary(User user) {
        List<Meal> breakfasts = List.of(
                new Meal("燕麦牛奶 + 水煮蛋", 350, 360, 19, 42, 13),
                new Meal("全麦吐司 + 鸡蛋 + 香蕉", 260, 330, 13, 50, 9),
                new Meal("小米粥 + 茶叶蛋 + 凉拌黄瓜", 320, 290, 16, 38, 8),
                new Meal("无糖酸奶 + 蓝莓 + 燕麦", 280, 270, 14, 40, 6),
                new Meal("豆浆 + 菜包 + 水煮蛋", 340, 350, 17, 44, 11),
                new Meal("玉米 + 牛奶 + 小番茄", 300, 310, 13, 48, 7),
                new Meal("鸡蛋饼 + 小米粥", 360, 390, 15, 52, 14)
        );
        List<Meal> lunches = List.of(
                new Meal("米饭 + 番茄炒蛋 + 清炒西兰花", 480, 620, 28, 72, 22),
                new Meal("糙米饭 + 香煎鸡胸肉 + 时蔬", 460, 580, 45, 60, 15),
                new Meal("荞麦面 + 卤牛肉 + 黄瓜丝", 440, 540, 35, 70, 14),
                new Meal("米饭 + 麻婆豆腐 + 清炒莴笋", 500, 660, 30, 76, 26),
                new Meal("杂粮饭 + 清蒸鲈鱼 + 西兰花", 470, 560, 42, 58, 16),
                new Meal("米饭 + 青椒鸡胸肉丝 + 番茄蛋汤", 480, 640, 34, 72, 23),
                new Meal("鸡胸肉沙拉 + 全麦面包", 400, 520, 40, 50, 16)
        );
        List<Meal> dinners = List.of(
                new Meal("小米粥 + 清炒时蔬 + 卤牛肉", 420, 430, 30, 40, 15),
                new Meal("番茄豆腐汤 + 杂粮饭", 460, 410, 22, 52, 12),
                new Meal("蒸红薯 + 白灼虾 + 凉拌菠菜", 400, 380, 30, 42, 8),
                new Meal("菌菇鸡汤 + 米饭", 480, 480, 28, 56, 16),
                new Meal("冬瓜排骨汤 + 米饭", 500, 520, 26, 60, 20),
                new Meal("蔬菜豆腐煲 + 杂粮饭", 440, 360, 20, 48, 10),
                new Meal("清蒸鱼 + 蒜蓉娃娃菜 + 米饭", 470, 460, 38, 50, 14)
        );
        List<Meal> snacks = List.of(
                new Meal("一个苹果", 200, 80, 0.5, 20, 0.3),
                new Meal("一小把坚果", 30, 160, 5, 6, 14),
                new Meal("无糖酸奶", 180, 120, 8, 12, 4)
        );

        LocalDate today = LocalDate.now();
        for (int i = 29; i >= 0; i--) {
            LocalDate date = today.minusDays(i);
            int idx = (29 - i) % 7;
            addDiary(user, date, "BREAKFAST", breakfasts.get(idx));
            addDiary(user, date, "LUNCH", lunches.get(idx));
            addDiary(user, date, "DINNER", dinners.get(idx));
            if ((29 - i) % 3 == 2) {
                addDiary(user, date, "SNACK", snacks.get(((29 - i) / 3) % snacks.size()));
            }
        }
    }

    /** 近 30 天饮水：1450-2500ml 波动，有达标有超标有不足 */
    private void seedSimpleWater(User user) {
        double[] amounts = {
                2100, 1800, 1950, 1600, 2200, 2400, 1750,
                2000, 1850, 2300, 1550, 2100, 2500, 1900,
                1700, 2250, 2050, 1450, 1900, 2350, 1800,
                2150, 1950, 2400, 1600, 2000, 1850, 2300,
                2050, 1900
        };
        String[] notes = {
                null, null, null, "忙起来忘了喝", null, "今天运动多喝了些", null,
                null, null, null, "开会没顾上", null, null, null,
                null, null, null, "外勤少喝了", null, null, null,
                null, null, null, "今天也少喝了", null, null, null,
                null, null
        };
        LocalDate today = LocalDate.now();
        for (int i = 0; i < amounts.length; i++) {
            addWater(user, today.minusDays(amounts.length - 1L - i), amounts[i], notes[i]);
        }
    }

    /** 收藏 8 道家常菜 */
    private void seedSimpleFavorites(User user) throws JsonProcessingException {
        addFavorite(user, buildRecipe("番茄炖牛腩", "酸甜开胃，牛腩软烂，补铁补蛋白的家常炖菜",
                List.of("牛腩 300g", "番茄 3 个", "洋葱 半个", "姜 3 片", "生抽 1 勺", "盐 少许", "香葱 1 根"),
                List.of("牛腩切块，冷水下锅焯水去血沫", "番茄划十字，开水烫后去皮切块", "洋葱切丝，姜切片", "热锅少油，下姜片洋葱炒香", "下番茄块炒出汤汁", "加入牛腩，加开水没过食材", "小火炖 1.5 小时至软烂", "加生抽和盐调味，撒葱花即可"),
                420, 35, 16, 24, "90 分钟", "中等", List.of("高蛋白", "家常菜", "补铁")));
        addFavorite(user, buildRecipe("麻婆豆腐", "微辣下饭，豆腐嫩滑，补充植物蛋白",
                List.of("嫩豆腐 1 块", "牛肉末 50g", "豆瓣酱 1 勺", "花椒 少许", "蒜 2 瓣", "葱花 少许"),
                List.of("豆腐切块，入开水焯一下捞出", "热锅少油，下牛肉末炒散", "下豆瓣酱和蒜末炒出红油", "加一小碗水烧开，下豆腐", "小火煮 3 分钟入味", "淀粉水勾芡，撒花椒和葱花"),
                280, 20, 14, 16, "20 分钟", "简单", List.of("微辣", "下饭", "豆制品")));
        addFavorite(user, buildRecipe("清蒸鲈鱼", "鱼肉细嫩，蒸制少油，清淡高蛋白",
                List.of("鲈鱼 1 条", "姜 4 片", "葱 2 根", "蒸鱼豉油 2 勺", "料酒 1 勺"),
                List.of("鲈鱼洗净，两面划刀", "铺姜片，淋料酒腌制 10 分钟", "水开后上锅蒸 8 分钟", "倒掉蒸出的汤汁，铺葱丝", "淋上蒸鱼豉油即可"),
                260, 36, 2, 10, "20 分钟", "简单", List.of("高蛋白", "清淡", "蒸菜")));
        addFavorite(user, buildRecipe("西兰花炒虾仁", "低脂高蛋白，虾仁 Q 弹，西兰花清脆",
                List.of("虾仁 150g", "西兰花 200g", "蒜 2 瓣", "盐 少许", "料酒 半勺"),
                List.of("虾仁加料酒腌制 10 分钟", "西兰花掰小朵，焯水 1 分钟", "热锅少油，下蒜片爆香", "下虾仁炒至变色", "下西兰花翻炒 2 分钟", "加盐调味即可"),
                240, 28, 14, 8, "15 分钟", "简单", List.of("低脂", "高蛋白", "快手菜")));
        addFavorite(user, buildRecipe("香菇滑鸡", "鸡肉嫩滑，香菇鲜香，少油少盐的清淡蛋白菜",
                List.of("鸡腿肉 250g", "鲜香菇 6 朵", "姜 3 片", "料酒 1 勺", "生抽 1 勺", "蚝油 半勺", "小葱 1 根"),
                List.of("鸡腿肉去骨切块，加料酒、生抽腌制 15 分钟", "香菇洗净切片", "热锅少油，下姜片爆香", "下鸡块翻炒至表面变色", "下香菇片翻炒 2 分钟", "加蚝油和少量清水焖 5 分钟", "撒葱花出锅"),
                320, 30, 8, 18, "25 分钟", "简单", List.of("高蛋白", "清淡", "家常菜")));
        addFavorite(user, buildRecipe("青椒鸡胸肉丝", "低脂高蛋白的快手菜，青椒爽脆，适合带饭",
                List.of("鸡胸肉 200g", "青椒 2 个", "姜 2 片", "料酒 1 勺", "生抽 1 勺", "淀粉 半勺", "盐 少许"),
                List.of("鸡胸肉切丝，加料酒、淀粉抓匀腌制 10 分钟", "青椒去籽切丝，姜切丝", "热锅少油，下姜丝爆香", "下鸡胸肉丝快速滑炒至变色", "下青椒丝大火翻炒 1 分钟", "加生抽和盐调味即可"),
                260, 32, 10, 9, "15 分钟", "简单", List.of("低脂", "高蛋白", "快手菜")));
        addFavorite(user, buildRecipe("番茄豆腐汤", "酸甜开胃，豆腐嫩滑，低脂低卡",
                List.of("嫩豆腐 1 块", "番茄 2 个", "鸡蛋 1 个", "葱 1 根", "盐 少许", "香油 几滴"),
                List.of("番茄切块，豆腐切块", "热锅少油，下番茄炒出汁", "加两碗水烧开", "下豆腐煮 3 分钟", "淋入蛋液搅成蛋花", "加盐调味，滴香油撒葱花"),
                180, 14, 14, 8, "15 分钟", "简单", List.of("低脂", "低卡", "家常菜")));
        addFavorite(user, buildRecipe("小米南瓜粥", "养胃好消化，南瓜自带甜味，适合早餐或晚餐",
                List.of("小米 60g", "南瓜 150g", "清水 800ml"),
                List.of("小米洗净", "南瓜去皮切小块", "一起下锅，加清水", "大火煮开后转小火煮 25 分钟", "煮至软烂浓稠即可"),
                200, 5, 40, 2, "30 分钟", "简单", List.of("养胃", "早餐", "补铁")));
    }

    /** 食谱本 8 个：覆盖早/午/晚/加餐 */
    private void seedSimpleRecipeBook(User user) {
        addRecipeBook(user, "燕麦香蕉牛奶杯", "五分钟搞定的高纤早餐，饱腹感强", "breakfast",
                "即食燕麦 40g\n香蕉 1 根\n纯牛奶 250ml\n蓝莓 一小把",
                "燕麦倒入杯中\n加入牛奶浸泡 5 分钟\n香蕉切片铺在上面\n撒上蓝莓即可",
                380, 14, 60, 9, "早餐,高纤,快手");
        addRecipeBook(user, "小米南瓜粥", "养胃好消化，早餐或晚餐都合适", "breakfast",
                "小米 60g\n南瓜 150g\n清水 800ml",
                "小米洗净\n南瓜去皮切小块\n一起下锅加清水\n煮 25 分钟至软烂",
                200, 5, 40, 2, "早餐,养胃,补铁");
        addRecipeBook(user, "青椒鸡胸肉丝", "低脂高蛋白快手菜，适合午餐带饭", "lunch",
                "鸡胸肉 200g\n青椒 2 个\n姜 2 片\n料酒 1 勺\n生抽 1 勺\n淀粉 半勺\n盐 少许",
                "鸡胸肉切丝，加料酒、淀粉抓匀腌制 10 分钟\n青椒去籽切丝\n热锅少油，下姜丝爆香\n下鸡胸肉丝滑炒至变色\n下青椒丝大火翻炒 1 分钟\n加生抽和盐调味即可",
                260, 32, 10, 9, "午餐,低脂,高蛋白");
        addRecipeBook(user, "西兰花炒虾仁", "低脂高蛋白，虾仁 Q 弹清脆", "lunch",
                "虾仁 150g\n西兰花 200g\n蒜 2 瓣\n盐 少许\n料酒 半勺",
                "虾仁加料酒腌制 10 分钟\n西兰花掰小朵焯水\n热锅少油下蒜片爆香\n下虾仁炒至变色\n下西兰花翻炒 2 分钟\n加盐调味",
                240, 28, 14, 8, "午餐,低脂,高蛋白");
        addRecipeBook(user, "番茄炖牛腩", "酸甜开胃的家常炖菜，补铁补蛋白", "dinner",
                "牛腩 300g\n番茄 3 个\n洋葱 半个\n姜 3 片\n生抽 1 勺\n盐 少许\n香葱 1 根",
                "牛腩切块焯水去血沫\n番茄去皮切块，洋葱切丝\n热锅少油炒香洋葱和姜\n下番茄炒出汁，加入牛腩\n加开水没过食材\n小火炖 1.5 小时\n调味撒葱花即可",
                420, 35, 16, 24, "晚餐,高蛋白,补铁");
        addRecipeBook(user, "麻婆豆腐", "微辣下饭，豆腐嫩滑", "dinner",
                "嫩豆腐 1 块\n牛肉末 50g\n豆瓣酱 1 勺\n花椒 少许\n蒜 2 瓣\n葱花 少许",
                "豆腐切块焯水\n热锅少油下牛肉末炒散\n下豆瓣酱蒜末炒香\n加水烧开下豆腐\n小火煮 3 分钟\n勾芡撒花椒葱花",
                280, 20, 14, 16, "晚餐,微辣,下饭");
        addRecipeBook(user, "清蒸鲈鱼", "鱼肉细嫩，蒸制少油", "dinner",
                "鲈鱼 1 条\n姜 4 片\n葱 2 根\n蒸鱼豉油 2 勺\n料酒 1 勺",
                "鲈鱼洗净两面划刀\n铺姜片淋料酒\n水开后蒸 8 分钟\n倒掉汤汁铺葱丝\n淋蒸鱼豉油",
                260, 36, 2, 10, "晚餐,高蛋白,清淡");
        addRecipeBook(user, "苹果酸奶杯", "下午加餐的清爽选择，低脂有饱腹感", "snack",
                "无糖酸奶 150g\n苹果 半个\n坚果碎 10g",
                "苹果切小丁\n与酸奶拌匀\n撒上坚果碎即可",
                180, 8, 22, 7, "加餐,低脂,水果");
    }

    /** 推荐历史 5 条：模拟在 AI 助手页完成的几次推荐调度 */
    private void seedSimpleHistory(User user) throws JsonProcessingException {
        UserProfileRequest profile = buildSimpleDemoProfile();

        RecommendationResponse.RecipeDto beef = buildRecipe("番茄炖牛腩", "酸甜开胃，牛腩软烂，补铁补蛋白的家常炖菜",
                List.of("牛腩 300g", "番茄 3 个", "洋葱 半个", "姜 3 片", "生抽 1 勺", "盐 少许", "香葱 1 根"),
                List.of("牛腩切块，冷水下锅焯水去血沫", "番茄划十字，开水烫后去皮切块", "洋葱切丝，姜切片", "热锅少油，下姜片洋葱炒香", "下番茄块炒出汤汁", "加入牛腩，加开水没过食材", "小火炖 1.5 小时至软烂", "加生抽和盐调味，撒葱花即可"),
                420, 35, 16, 24, "90 分钟", "中等", List.of("高蛋白", "家常菜", "补铁"));
        RecommendationResponse.RecipeDto fish = buildRecipe("清蒸鲈鱼", "鱼肉细嫩，蒸制少油，清淡高蛋白",
                List.of("鲈鱼 1 条", "姜 4 片", "葱 2 根", "蒸鱼豉油 2 勺", "料酒 1 勺"),
                List.of("鲈鱼洗净，两面划刀", "铺姜片，淋料酒腌制 10 分钟", "水开后上锅蒸 8 分钟", "倒掉蒸出的汤汁，铺葱丝", "淋上蒸鱼豉油即可"),
                260, 36, 2, 10, "20 分钟", "简单", List.of("高蛋白", "清淡", "蒸菜"));
        RecommendationResponse.RecipeDto chicken = buildRecipe("青椒鸡胸肉丝", "低脂高蛋白的快手菜，青椒爽脆，适合带饭",
                List.of("鸡胸肉 200g", "青椒 2 个", "姜 2 片", "料酒 1 勺", "生抽 1 勺", "淀粉 半勺", "盐 少许"),
                List.of("鸡胸肉切丝，加料酒、淀粉抓匀腌制 10 分钟", "青椒去籽切丝，姜切丝", "热锅少油，下姜丝爆香", "下鸡胸肉丝快速滑炒至变色", "下青椒丝大火翻炒 1 分钟", "加生抽和盐调味即可"),
                260, 32, 10, 9, "15 分钟", "简单", List.of("低脂", "高蛋白", "快手菜"));
        RecommendationResponse.RecipeDto shrimp = buildRecipe("西兰花炒虾仁", "低脂高蛋白，虾仁 Q 弹，西兰花清脆",
                List.of("虾仁 150g", "西兰花 200g", "蒜 2 瓣", "盐 少许", "料酒 半勺"),
                List.of("虾仁加料酒腌制 10 分钟", "西兰花掰小朵，焯水 1 分钟", "热锅少油，下蒜片爆香", "下虾仁炒至变色", "下西兰花翻炒 2 分钟", "加盐调味即可"),
                240, 28, 14, 8, "15 分钟", "简单", List.of("低脂", "高蛋白", "快手菜"));
        RecommendationResponse.RecipeDto mushroom = buildRecipe("香菇滑鸡", "鸡肉嫩滑，香菇鲜香，少油少盐的清淡蛋白菜",
                List.of("鸡腿肉 250g", "鲜香菇 6 朵", "姜 3 片", "料酒 1 勺", "生抽 1 勺", "蚝油 半勺", "小葱 1 根"),
                List.of("鸡腿肉去骨切块，加料酒、生抽腌制 15 分钟", "香菇洗净切片", "热锅少油，下姜片爆香", "下鸡块翻炒至表面变色", "下香菇片翻炒 2 分钟", "加蚝油和少量清水焖 5 分钟", "撒葱花出锅"),
                320, 30, 8, 18, "25 分钟", "简单", List.of("高蛋白", "清淡", "家常菜"));
        RecommendationResponse.RecipeDto tofuSoup = buildRecipe("番茄豆腐汤", "酸甜开胃，豆腐嫩滑，低脂低卡",
                List.of("嫩豆腐 1 块", "番茄 2 个", "鸡蛋 1 个", "葱 1 根", "盐 少许", "香油 几滴"),
                List.of("番茄切块，豆腐切块", "热锅少油，下番茄炒出汁", "加两碗水烧开", "下豆腐煮 3 分钟", "淋入蛋液搅成蛋花", "加盐调味，滴香油撒葱花"),
                180, 14, 14, 8, "15 分钟", "简单", List.of("低脂", "低卡", "家常菜"));
        RecommendationResponse.RecipeDto porridge = buildRecipe("小米南瓜粥", "养胃好消化，南瓜自带甜味，适合早餐",
                List.of("小米 60g", "南瓜 150g", "清水 800ml"),
                List.of("小米洗净", "南瓜去皮切小块", "一起下锅，加清水", "大火煮开后转小火煮 25 分钟", "煮至软烂浓稠即可"),
                200, 5, 40, 2, "30 分钟", "简单", List.of("养胃", "早餐", "补铁"));
        RecommendationResponse.RecipeDto yogurtCup = buildRecipe("苹果酸奶杯", "下午加餐的清爽选择，低脂有饱腹感",
                List.of("无糖酸奶 150g", "苹果 半个", "坚果碎 10g"),
                List.of("苹果切小丁", "与酸奶拌匀", "撒上坚果碎即可"),
                180, 8, 22, 7, "5 分钟", "简单", List.of("低脂", "水果", "加餐"));
        RecommendationResponse.RecipeDto eggSnack = buildRecipe("水煮蛋 + 小番茄", "最简单的加餐组合，饱腹又低卡",
                List.of("鸡蛋 1 个", "小番茄 6 颗"),
                List.of("鸡蛋冷水下锅，水开后煮 8 分钟", "捞出过凉水剥壳", "搭配小番茄食用"),
                90, 7, 8, 5, "10 分钟", "简单", List.of("低卡", "加餐", "高蛋白"));

        addHistory(user, profile,
                "根据你的身高 165cm、体重 55kg 和久坐办公的生活方式，建议每日约 1800 kcal，清淡饮食配合规律三餐逐步塑形。",
                List.of(beef, fish),
                List.of("三餐定时，避免宵夜", "每天步行 7000 步以上", "注意补铁，可适量吃牛肉、鲈鱼"),
                1800, 70, 210, 55, "正常（BMI 20.2）", "基础代谢约 1280 kcal");

        addHistory(user, profile,
                "工作日早餐要快手又扛饿，推荐几道 10 分钟内搞定的高蛋白早餐。",
                List.of(porridge, eggSnack),
                List.of("前一晚把燕麦泡好，早上更快", "鸡蛋是早餐最方便的蛋白质", "搭配水果补充维生素"),
                1800, 70, 210, 55, "正常（BMI 20.2）", "基础代谢约 1280 kcal");

        addHistory(user, profile,
                "针对中午带饭的需求，推荐低油低盐、二次加热也不难吃的快手菜。",
                List.of(chicken, shrimp),
                List.of("周末备好一周的鸡胸肉和蔬菜", "带饭保证蛋白质与蔬菜各占一半", "主食粗细搭配更扛饿"),
                1800, 70, 210, 55, "正常（BMI 20.2）", "基础代谢约 1280 kcal");

        addHistory(user, profile,
                "晚餐要清淡好消化，同时兼顾补铁和蛋白质，推荐几道适合晚上吃的家常菜。",
                List.of(tofuSoup, mushroom),
                List.of("晚餐控制在睡前 3 小时吃完", "少油少盐，蒸煮优先", "豆腐和鸡肉都是优质蛋白"),
                1800, 70, 210, 55, "正常（BMI 20.2）", "基础代谢约 1280 kcal");

        addHistory(user, profile,
                "下午容易饿，加餐选对才不会打乱减脂节奏。",
                List.of(yogurtCup, eggSnack),
                List.of("加餐控制在 150 kcal 以内", "优先选酸奶、水果、水煮蛋", "避开饼干和含糖饮料"),
                1800, 70, 210, 55, "正常（BMI 20.2）", "基础代谢约 1280 kcal");
    }

    private UserProfileRequest buildSimpleDemoProfile() {
        UserProfileRequest profile = new UserProfileRequest();
        profile.setGender(UserProfileRequest.Gender.FEMALE);
        profile.setAge(26);
        profile.setHeightCm(165.0);
        profile.setWeightKg(55.0);
        profile.setActivityLevel(UserProfileRequest.ActivityLevel.LIGHT);
        profile.setHealthGoal(UserProfileRequest.HealthGoal.LOSE_WEIGHT);
        profile.setFoodPreferences(List.of("米饭", "番茄", "鸡蛋", "鸡胸肉", "西兰花", "豆腐", "苹果", "酸奶", "燕麦", "玉米"));
        profile.setFoodAllergies(List.of("花生"));
        profile.setTastePreferences(List.of(UserProfileRequest.TastePreference.LIGHT, UserProfileRequest.TastePreference.SPICY));
        profile.setRegion("西南（四川/重庆/云南）");
        profile.setAdditionalNotes(List.of("久坐办公", "睡眠不足", "轻度贫血"));
        return profile;
    }

    /** 历史记录：营养建议可自定义（供不同画像的演示账号使用） */
    private void addHistory(User user, UserProfileRequest profile,
                            String summary, List<RecommendationResponse.RecipeDto> recipes,
                            List<String> tips, int calories, int protein, int carbs, int fat,
                            String bmiCategory, String metabolismNote) throws JsonProcessingException {
        RecommendationResponse response = new RecommendationResponse();
        response.setSummary(summary);

        RecommendationResponse.NutritionalAdvice advice = new RecommendationResponse.NutritionalAdvice();
        advice.setDailyCalories(calories);
        advice.setProteinGrams(protein);
        advice.setCarbsGrams(carbs);
        advice.setFatGrams(fat);
        advice.setBmiCategory(bmiCategory);
        advice.setMetabolismNote(metabolismNote);
        response.setNutritionalAdvice(advice);
        response.setRecipes(recipes);
        response.setGeneralTips(tips);
        response.setAiProvider("mock");
        response.setGeneratedAt(System.currentTimeMillis());

        RecommendationRecord record = new RecommendationRecord();
        record.setUser(user);
        record.setProfileJson(objectMapper.writeValueAsString(profile));
        record.setResponseJson(objectMapper.writeValueAsString(response));
        record.setAiProvider("mock");
        recommendationRecordRepository.save(record);
    }

    private void addWater(User user, LocalDate date, Double amountMl, String note) {
        WaterIntake w = new WaterIntake();
        w.setUser(user);
        w.setRecordDate(date);
        w.setAmountMl(amountMl);
        w.setNote(note);
        waterIntakeRepository.save(w);
    }

    private void addDiary(User user, LocalDate date, String mealType, Meal meal) {
        addDiary(user, date, mealType, meal.name(), meal.grams(), meal.kcal(), meal.protein(), meal.carbs(), meal.fat());
    }
}