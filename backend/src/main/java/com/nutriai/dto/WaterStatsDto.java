package com.nutriai.dto;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@NoArgsConstructor
@AllArgsConstructor
public class WaterStatsDto {

    /** 今日已饮（ml） */
    private Double todayAmountMl;
    /** 每日目标（ml） */
    private Double targetMl;
    /** 今日达标率（%） */
    private Double todayPercent;
    /** 近 7 天累计（ml） */
    private Double weekTotalMl;
    /** 近 7 天日均（ml） */
    private Double weekAvgMl;
    /** 近 7 天有记录的天数 */
    private int weekDays;
    /** 历史记录总天数 */
    private long totalRecords;
}