package com.nutriai.dto;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDate;
import java.time.LocalDateTime;

@Data
@NoArgsConstructor
@AllArgsConstructor
public class WaterIntakeDto {

    private Long id;
    private Double amountMl;
    private LocalDate recordDate;
    private String note;
    private LocalDateTime createdAt;

    public static WaterIntakeDto from(com.nutriai.entity.WaterIntake w) {
        return new WaterIntakeDto(
                w.getId(),
                w.getAmountMl(),
                w.getRecordDate(),
                w.getNote(),
                w.getCreatedAt()
        );
    }
}