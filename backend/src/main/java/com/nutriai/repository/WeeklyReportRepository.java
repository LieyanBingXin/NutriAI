package com.nutriai.repository;

import com.nutriai.entity.WeeklyReport;
import org.springframework.data.jpa.repository.JpaRepository;

import java.time.LocalDate;
import java.util.Optional;

public interface WeeklyReportRepository extends JpaRepository<WeeklyReport, Long> {

    Optional<WeeklyReport> findByUserIdAndWeekStartAndWeekEnd(Long userId, LocalDate weekStart, LocalDate weekEnd);
}