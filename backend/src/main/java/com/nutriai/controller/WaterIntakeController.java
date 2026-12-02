package com.nutriai.controller;

import com.nutriai.dto.ApiResponse;
import com.nutriai.dto.WaterIntakeDto;
import com.nutriai.dto.WaterIntakeRequest;
import com.nutriai.dto.WaterStatsDto;
import com.nutriai.exception.AiApiException;
import com.nutriai.service.AuthService;
import com.nutriai.service.WaterIntakeService;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpHeaders;
import org.springframework.web.bind.annotation.*;

import java.io.PrintWriter;
import java.util.List;

@RestController
@RequestMapping("/api/water")
@RequiredArgsConstructor
public class WaterIntakeController {

    private final WaterIntakeService waterIntakeService;
    private final AuthService authService;

    @PostMapping
    public ApiResponse<WaterIntakeDto> add(@Valid @RequestBody WaterIntakeRequest request) {
        Long userId = requireUserId();
        return ApiResponse.success(waterIntakeService.addRecord(userId, request));
    }

    @GetMapping
    public ApiResponse<Page<WaterIntakeDto>> list(
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        Long userId = requireUserId();
        return ApiResponse.success(waterIntakeService.listRecords(userId, PageRequest.of(page, size)));
    }

    @GetMapping("/chart")
    public ApiResponse<List<WaterIntakeDto>> chart(
            @RequestParam(required = false) Integer days) {
        Long userId = requireUserId();
        return ApiResponse.success(waterIntakeService.listRecordsForChart(userId, days));
    }

    @GetMapping("/stats")
    public ApiResponse<WaterStatsDto> stats() {
        Long userId = requireUserId();
        return ApiResponse.success(waterIntakeService.getStats(userId));
    }

    @DeleteMapping("/{id}")
    public ApiResponse<String> delete(@PathVariable Long id) {
        Long userId = requireUserId();
        waterIntakeService.deleteRecord(userId, id);
        return ApiResponse.success("已删除");
    }

    @GetMapping("/export")
    public void exportCsv(HttpServletResponse response) {
        Long userId = requireUserId();
        response.setContentType("text/csv; charset=UTF-8");
        response.setHeader(HttpHeaders.CONTENT_DISPOSITION,
                "attachment; filename=\"water_intake.csv\"; filename*=UTF-8''water_intake.csv");
        response.setCharacterEncoding("UTF-8");
        response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
        try (PrintWriter w = response.getWriter()) {
            w.println("\uFEFF日期,饮水量(ml),备注");
            List<WaterIntakeDto> all = waterIntakeService.listAll(userId);
            for (WaterIntakeDto r : all) {
                w.printf("%s,%s,%s%n",
                        r.getRecordDate() != null ? r.getRecordDate().toString() : "",
                        r.getAmountMl() != null ? String.format(java.util.Locale.ROOT, "%.0f", r.getAmountMl()) : "",
                        csvCell(r.getNote()));
            }
        } catch (Exception e) {
            throw new AiApiException(500, "导出CSV失败");
        }
    }

    private String csvCell(String value) {
        if (value == null) return "\"\"";
        String v = value.replace("\"", "\"\"");
        if (!v.isEmpty() && "=+-@\t\r".indexOf(v.charAt(0)) >= 0) {
            v = "'" + v;
        }
        return "\"" + v + "\"";
    }

    private Long requireUserId() {
        Long userId = authService.getCurrentUserId();
        if (userId == null) {
            throw new AiApiException(401, "请先登录");
        }
        return userId;
    }
}