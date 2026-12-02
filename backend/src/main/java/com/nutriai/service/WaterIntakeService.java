package com.nutriai.service;

import com.nutriai.dto.WaterIntakeDto;
import com.nutriai.dto.WaterIntakeRequest;
import com.nutriai.dto.WaterStatsDto;
import com.nutriai.entity.User;
import com.nutriai.entity.WaterIntake;
import com.nutriai.exception.AiApiException;
import com.nutriai.repository.UserRepository;
import com.nutriai.repository.WaterIntakeRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.List;

@Slf4j
@Service
@RequiredArgsConstructor
public class WaterIntakeService {

    /** 每日推荐饮水量（ml），用于达标率计算 */
    public static final double DAILY_TARGET_ML = 2000.0;

    private final WaterIntakeRepository waterIntakeRepository;
    private final UserRepository userRepository;

    @Transactional
    public WaterIntakeDto addRecord(Long userId, WaterIntakeRequest request) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new AiApiException(404, "用户不存在"));

        LocalDate date = request.getRecordDate() != null ? request.getRecordDate() : LocalDate.now();
        double amount = request.getAmountMl();

        // 同一天多次喝水 → 累加，便于“今日已喝”与图表按天统计
        WaterIntake existing = waterIntakeRepository.findByUserIdAndRecordDate(userId, date).orElse(null);
        if (existing != null) {
            existing.setAmountMl(Math.round((existing.getAmountMl() + amount) * 10) / 10.0);
            if (request.getNote() != null && !request.getNote().isBlank()) {
                existing.setNote(request.getNote());
            }
            return WaterIntakeDto.from(waterIntakeRepository.save(existing));
        }

        WaterIntake record = new WaterIntake();
        record.setUser(user);
        record.setAmountMl(amount);
        record.setRecordDate(date);
        record.setNote(request.getNote());
        record = waterIntakeRepository.save(record);

        log.info("饮水记录新增: userId={}, amount={}ml, date={}", userId, amount, date);
        return WaterIntakeDto.from(record);
    }

    @Transactional
    public void deleteRecord(Long userId, Long recordId) {
        WaterIntake record = waterIntakeRepository.findById(recordId)
                .orElseThrow(() -> new AiApiException(404, "记录不存在"));
        if (!record.getUser().getId().equals(userId)) {
            throw new AiApiException(403, "无权删除此记录");
        }
        waterIntakeRepository.delete(record);
        log.info("饮水记录删除: userId={}, recordId={}", userId, recordId);
    }

    public Page<WaterIntakeDto> listRecords(Long userId, Pageable pageable) {
        Page<WaterIntake> page = waterIntakeRepository.findByUserIdOrderByRecordDateDesc(userId, pageable);
        List<WaterIntakeDto> dtos = page.getContent().stream().map(WaterIntakeDto::from).toList();
        return new PageImpl<>(dtos, pageable, page.getTotalElements());
    }

    public List<WaterIntakeDto> listRecordsForChart(Long userId, Integer days) {
        LocalDate since = days != null
                ? LocalDate.now().minusDays(days)
                : LocalDate.now().minusDays(30);
        return waterIntakeRepository
                .findByUserIdAndRecordDateAfterOrderByRecordDateAsc(userId, since)
                .stream().map(WaterIntakeDto::from).toList();
    }

    /** 导出用：返回用户全部饮水记录（按日期倒序） */
    public List<WaterIntakeDto> listAll(Long userId) {
        return waterIntakeRepository.findAllByUserIdOrderByRecordDateDesc(userId).stream()
                .map(WaterIntakeDto::from)
                .toList();
    }

    public WaterStatsDto getStats(Long userId) {
        List<WaterIntake> all = waterIntakeRepository.findAllByUserIdOrderByRecordDateDesc(userId);

        LocalDate today = LocalDate.now();
        double todayAmount = waterIntakeRepository.findByUserIdAndRecordDate(userId, today)
                .map(WaterIntake::getAmountMl).orElse(0.0);

        LocalDate weekStart = today.minusDays(6);
        double weekTotal = 0;
        int weekDays = 0;
        for (WaterIntake w : all) {
            if (w.getRecordDate() != null && !w.getRecordDate().isBefore(weekStart)) {
                weekTotal += w.getAmountMl() != null ? w.getAmountMl() : 0;
                weekDays++;
            }
        }

        double todayPercent = Math.round((todayAmount / DAILY_TARGET_ML) * 1000) / 10.0;
        double weekAvg = Math.round((weekTotal / 7.0) * 10) / 10.0;

        return new WaterStatsDto(
                todayAmount,
                DAILY_TARGET_ML,
                todayPercent,
                Math.round(weekTotal * 10) / 10.0,
                weekAvg,
                weekDays,
                all.size()
        );
    }
}