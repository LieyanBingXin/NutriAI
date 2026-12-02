package com.nutriai.repository;

import com.nutriai.entity.WaterIntake;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

public interface WaterIntakeRepository extends JpaRepository<WaterIntake, Long> {

    Page<WaterIntake> findByUserIdOrderByRecordDateDesc(Long userId, Pageable pageable);

    Optional<WaterIntake> findByUserIdAndRecordDate(Long userId, LocalDate recordDate);

    Optional<WaterIntake> findFirstByUserIdOrderByCreatedAtDesc(Long userId);

    @Query("SELECT w FROM WaterIntake w WHERE w.user.id = :userId AND w.recordDate >= :since ORDER BY w.recordDate ASC")
    List<WaterIntake> findByUserIdAndRecordDateAfterOrderByRecordDateAsc(Long userId, LocalDate since);

    @Query("SELECT w FROM WaterIntake w WHERE w.user.id = :userId ORDER BY w.recordDate DESC")
    List<WaterIntake> findAllByUserIdOrderByRecordDateDesc(Long userId);

    long countByUserId(Long userId);
}