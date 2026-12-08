package com.servicepilot.dto;

import jakarta.validation.constraints.*;

public class BookingDtos {

    public record BookingRequest(
            @NotBlank @Size(max = 80) String customerName,
            @NotBlank @Email @Size(max = 150) String email,
            @NotBlank @Size(max = 20) String phone,
            @NotBlank @Size(max = 80) String service,
            @NotBlank @Size(max = 20) String date,
            @NotBlank @Size(max = 40) String timeSlot,
            @NotBlank @Size(max = 500) String address,
            @Size(max = 1000) String description,
            Double latitude,
            Double longitude
    ) {}

    public record TrackingRequest(
            @NotNull @Min(-90) @Max(90) Double latitude,
            @NotNull @Min(-180) @Max(180) Double longitude
    ) {}

    public record RatingRequest(
            @NotNull @Min(1) @Max(5) Integer rating,
            @Size(max = 500) String reviewComment
    ) {}

    public record ContactRequest(
            @NotBlank @Size(max = 80) String name,
            @NotBlank @Email @Size(max = 150) String email,
            @NotBlank @Size(max = 150) String subject,
            @NotBlank @Size(max = 1500) String message
    ) {}
}
