package com.nutriai.controller;

import com.nutriai.config.NutriAiProperties;
import com.nutriai.dto.ApiResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.Map;

/**
 * 应用级公共配置接口（无需登录）。
 */
@RestController
@RequestMapping("/api/app")
@RequiredArgsConstructor
public class AppController {

    private final NutriAiProperties properties;

    @GetMapping("/config")
    public ApiResponse<Map<String, String>> config() {
        return ApiResponse.success(Map.of(
                "apkDownloadUrl", properties.getApkDownloadUrl() == null ? "" : properties.getApkDownloadUrl()
        ));
    }

    /** 自托管下载安卓 APK：从本机文件路径读取并作为附件返回，点击即下，不经过 GitHub。 */
    @GetMapping("/download-apk")
    public ResponseEntity<Resource> downloadApk() {
        String filePath = properties.getApkFilePath();
        if (filePath == null || filePath.isBlank()) {
            return ResponseEntity.notFound().build();
        }
        Path path = Paths.get(filePath);
        if (!Files.isReadable(path)) {
            return ResponseEntity.notFound().build();
        }
        Resource resource = new FileSystemResource(path);
        long length;
        try {
            length = resource.contentLength();
        } catch (IOException e) {
            length = -1;
        }
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"NutriAI.apk\"")
                .contentType(MediaType.parseMediaType("application/vnd.android.package-archive"))
                .contentLength(length > 0 ? length : -1)
                .body(resource);
    }
}