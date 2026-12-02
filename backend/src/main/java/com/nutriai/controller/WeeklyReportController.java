package com.nutriai.controller;

import com.nutriai.dto.ApiResponse;
import com.nutriai.dto.WeeklyReportResponse;
import com.nutriai.exception.AiApiException;
import com.nutriai.service.AuthService;
import com.nutriai.service.WeeklyReportService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/report")
@RequiredArgsConstructor
public class WeeklyReportController {

    private final WeeklyReportService weeklyReportService;
    private final AuthService authService;

    @GetMapping("/weekly")
    public ApiResponse<WeeklyReportResponse> weekly(
            @RequestParam(required = false, defaultValue = "false") boolean force) {
        Long userId = requireUserId();
        return ApiResponse.success(weeklyReportService.generate(userId, force));
    }

    private Long requireUserId() {
        Long userId = authService.getCurrentUserId();
        if (userId == null) {
            throw new AiApiException(401, "请先登录");
        }
        return userId;
    }
}