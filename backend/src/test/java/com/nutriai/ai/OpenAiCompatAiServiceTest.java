package com.nutriai.ai;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

class OpenAiCompatAiServiceTest {

    private final ObjectMapper mapper = new ObjectMapper();

    private JsonNode asJson(String s) throws Exception {
        return mapper.readTree(s);
    }

    @Test
    @DisplayName("extractJson：纯对象原样返回")
    void pureObject() throws Exception {
        String in = "{\"intent\":\"CHAT\",\"entities\":{},\"reply\":\"好\"}";
        assertEquals(in, OpenAiCompatAiService.extractJson(in));
    }

    @Test
    @DisplayName("extractJson：```json 代码块提取")
    void fencedJson() throws Exception {
        String in = "```json\n{\"intent\":\"CHAT\",\"entities\":{}}\n```";
        assertEquals("{\"intent\":\"CHAT\",\"entities\":{}}", OpenAiCompatAiService.extractJson(in));
    }

    @Test
    @DisplayName("extractJson：无标注代码块提取")
    void fencedNoLang() throws Exception {
        String in = "```\n{\"intent\":\"CHAT\"}\n```";
        assertEquals("{\"intent\":\"CHAT\"}", OpenAiCompatAiService.extractJson(in));
    }

    @Test
    @DisplayName("extractJson：前后夹多余文字，只取 JSON")
    void surroundedText() throws Exception {
        String in = "好的，识别结果如下：{\"intent\":\"WATER_RECORD\",\"entities\":{\"amountMl\":500}} 希望有帮助";
        assertEquals("{\"intent\":\"WATER_RECORD\",\"entities\":{\"amountMl\":500}}", OpenAiCompatAiService.extractJson(in));
    }

    @Test
    @DisplayName("extractJson：对象尾随逗号移除")
    void trailingCommaObject() throws Exception {
        String in = "{\"a\":1,\"b\":2,}";
        assertEquals("{\"a\":1,\"b\":2}", OpenAiCompatAiService.extractJson(in));
    }

    @Test
    @DisplayName("extractJson：数组尾随逗号移除")
    void trailingCommaArray() throws Exception {
        String in = "{\"items\":[\"鸡蛋\",\"牛奶\",]}";
        assertEquals("{\"items\":[\"鸡蛋\",\"牛奶\"]}", OpenAiCompatAiService.extractJson(in));
    }

    @Test
    @DisplayName("extractJson：字符串内花括号不干扰括号匹配")
    void braceInsideString() throws Exception {
        String in = "{\"reply\":\"我说：{没事} 别担心\",\"intent\":\"CHAT\"}";
        JsonNode node = asJson(OpenAiCompatAiService.extractJson(in));
        assertEquals("CHAT", node.get("intent").asText());
        assertTrue(node.get("reply").asText().contains("没事"));
    }

    @Test
    @DisplayName("extractJson：JSON 截断不抛异常，返回非空")
    void truncatedDoesNotThrow() {
        String in = "{\"intent\":\"FOOD_DIARY\",\"entities\":{\"foodName\":\"番茄炒蛋\"";
        String out = OpenAiCompatAiService.extractJson(in);
        assertNotNull(out);
        assertTrue(out.startsWith("{"));
    }

    @Test
    @DisplayName("extractJson：完整复杂 FOOD_DIARY 提取后仍为合法 JSON")
    void complexFoodDiary() throws Exception {
        String in = "```json\n{\"intent\":\"FOOD_DIARY\",\"entities\":{\"foodName\":\"番茄炒蛋\",\"mealType\":\"晚餐\",\"calories\":320.5,\"protein\":18.2,\"carbs\":12.0,\"fat\":22.1,\"amountGram\":200},\"reply\":\"要记入吗？\"}\n```";
        JsonNode node = asJson(OpenAiCompatAiService.extractJson(in));
        assertEquals("FOOD_DIARY", node.get("intent").asText());
        assertEquals("番茄炒蛋", node.get("entities").get("foodName").asText());
        assertEquals(320.5, node.get("entities").get("calories").asDouble(), 0.001);
    }

    @Test
    @DisplayName("extractJson：CHAT 空 entities 提取")
    void chatEmptyEntities() throws Exception {
        String in = "```json\n{\"intent\":\"CHAT\",\"entities\":{},\"reply\":\"今天想吃什么？\"}\n```";
        JsonNode node = asJson(OpenAiCompatAiService.extractJson(in));
        assertEquals("CHAT", node.get("intent").asText());
        assertTrue(node.get("entities").isObject());
    }
}