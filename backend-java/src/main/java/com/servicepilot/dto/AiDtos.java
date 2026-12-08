package com.servicepilot.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public class AiDtos {
    public record ChatRequest(
            @NotBlank @Size(max = 500) String message
    ) {}

    public record ChatResponse(
            String reply,
            String recommendedService,
            String estimatedPrice
    ) {}
}
