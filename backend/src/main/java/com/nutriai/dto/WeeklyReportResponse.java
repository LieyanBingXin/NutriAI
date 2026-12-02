package com.nutriai.dto;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@NoArgsConstructor
@AllArgsConstructor
public class WeeklyReportResponse {

    /** AI 生成的周报内容（Markdown） */
    private String reportMarkdown;
    private String weekStart;
    private String weekEnd;

    /** 有记录日的日均摄入 */
    private Double avgCalories;
    private Double avgProtein;
    private Double avgCarbs;
    private Double avgFat;

    /** 本周体重变化（kg，正增负减） */
    private Double weightChangeKg;

    /** 本周累计饮水（ml） */
    private Double totalWaterMl;

    /** 本周有饮食记录的天数 */
    private int recordDays;
    /** 本周饮食记录总条数 */
    private int totalItems;

    /** 生成来源：provider 名或 local（本地规则兜底） */
    private String aiProvider;
}