package com.nutriai.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.nutriai.ai.OpenAiCompatAiService;
import com.nutriai.config.NutriAiProperties;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.web.reactive.function.client.WebClient;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 真实 AI 冒烟测试：验证「规则优先 + AI 兜底」结构化意图解析在真实模型（DeepSeek）下
 * 能返回可解析的 JSON 并正确理解用户意图。需要环境变量 AI_API_KEY，否则自动跳过。
 * 标记为 live，便于将来与常规单元测试隔离，避免无 key 的 CI 环境烧 token。
 */
@Tag("live")
@EnabledIfEnvironmentVariable(named = "AI_API_KEY", matches = ".+")
class AiIntentLiveTest {

    private OpenAiCompatAiService ai;
    private AssistantIntentService intentService;

    @BeforeEach
    void setUp() {
        NutriAiProperties props = new NutriAiProperties();
        props.getAi().setProvider("openai-compat");
        props.getAi().setApiKey(System.getenv("AI_API_KEY"));
        props.getAi().setApiEndpoint(System.getenv().getOrDefault("AI_API_ENDPOINT", "https://api.deepseek.com/v1"));
        props.getAi().setModel(System.getenv().getOrDefault("AI_MODEL", "deepseek-chat"));
        ai = new OpenAiCompatAiService(props, WebClient.builder(), new ObjectMapper(), null);
        intentService = new AssistantIntentService(
                null, null, null, null, null, null, null, null, null, null, null, null);
    }

    private Map<?, ?> entities(Map<String, Object> parsed) {
        Object e = parsed.get("entities");
        return e instanceof Map ? (Map<?, ?>) e : Map.of();
    }

    @Test
    @DisplayName("便利贴挂食谱名 + 指代「就记这个」→ FOOD_DIARY 指向该食谱")
    void stickyNoteReferenceResolvesToFoodDiary() {
        List<Map<String, String>> tags = List.of(
                Map.of("kind", "custom", "name", "食谱「番茄炒蛋」"));
        String ctx = intentService.buildAiIntentContext("就记这个", tags, null, null);
        Map<String, Object> parsed = ai.jsonResult(AssistantIntentService.AI_INTENT_PARSE_PROMPT, ctx, 350);

        assertNotNull(parsed);
        String intent = String.valueOf(parsed.get("intent")).toUpperCase();
        assertEquals("FOOD_DIARY", intent, "上下文 = " + ctx + "，实际解析 = " + parsed);
        String foodName = String.valueOf(entities(parsed).get("foodName"));
        assertTrue(foodName.contains("番茄"), "foodName 实际 = " + foodName + "，解析 = " + parsed);
    }

    @Test
    @DisplayName("自然语言报体重 → WEIGHT_RECORD 且数值合理")
    void weightRecordParsed() {
        String ctx = intentService.buildAiIntentContext("我最近瘦到 68.5 公斤了", null, null, null);
        Map<String, Object> parsed = ai.jsonResult(AssistantIntentService.AI_INTENT_PARSE_PROMPT, ctx, 350);

        assertNotNull(parsed);
        assertEquals("WEIGHT_RECORD", String.valueOf(parsed.get("intent")).toUpperCase(),
                "上下文 = " + ctx + "，实际解析 = " + parsed);
        Object w = entities(parsed).get("weightKg");
        double weight = ((Number) w).doubleValue();
        assertTrue(weight >= 60 && weight <= 70, "weightKg 实际 = " + w);
    }

    @Test
    @DisplayName("闲聊 → CHAT（宁可判 CHAT 也不强行曲解）")
    void chitChatParsedAsChat() {
        String ctx = intentService.buildAiIntentContext("今天心情不太好，陪我聊聊", null, null, null);
        Map<String, Object> parsed = ai.jsonResult(AssistantIntentService.AI_INTENT_PARSE_PROMPT, ctx, 350);

        assertNotNull(parsed);
        assertEquals("CHAT", String.valueOf(parsed.get("intent")).toUpperCase(),
                "上下文 = " + ctx + "，实际解析 = " + parsed);
    }
}