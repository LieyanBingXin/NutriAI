package com.nutriai.entity;

import jakarta.persistence.*;
import lombok.Data;
import lombok.NoArgsConstructor;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

import java.time.LocalDate;
import java.time.LocalDateTime;

/**
 * AI 健康周报 —— 保存已生成的周报结果，避免每次打开页面都重复调用 AI。
 * 通过 dataFingerprint 判断饮食/体重/饮水数据是否有新变化，有变化时才重新生成。
 */
@Data
@NoArgsConstructor
@Entity
@Table(name = "weekly_reports", indexes = {
        @Index(name = "idx_weeklyreport_user_week", columnList = "user_id, week_start, week_end")
})
public class WeeklyReport {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "user_id", nullable = false)
    private User user;

    private LocalDate weekStart;
    private LocalDate weekEnd;

    @Column(columnDefinition = "TEXT")
    private String reportMarkdown;

    private Double avgCalories;
    private Double avgProtein;
    private Double avgCarbs;
    private Double avgFat;
    private Double weightChangeKg;
    private Double totalWaterMl;
    private Integer recordDays;
    private Integer totalItems;

    @Column(length = 50)
    private String aiProvider;

    /** 数据指纹：饮食/体重/饮水记录数与最新记录时间，变化则重新生成 */
    @Column(length = 200)
    private String dataFingerprint;

    @CreationTimestamp
    @Column(updatable = false)
    private LocalDateTime createdAt;

    @UpdateTimestamp
    private LocalDateTime updatedAt;
}