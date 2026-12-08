package com.servicepilot.dto;

import com.servicepilot.model.User;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public class AuthDtos {

    public record SignupRequest(
            @NotBlank @Size(max = 80) String name,
            @NotBlank @Email @Size(max = 150) String email,
            @NotBlank @Size(min = 6, max = 100) String password
    ) {}

    public record LoginRequest(
            @NotBlank @Email String email,
            @NotBlank String password
    ) {}

    public record ProfileUpdateRequest(
            @NotBlank @Size(max = 80) String name,
            @Size(max = 20) String phone,
            String avatar
    ) {}

    public record UserResponse(
            Long id,
            String name,
            String email,
            String phone,
            String avatar,
            String role
    ) {
        public static UserResponse from(User user) {
            return new UserResponse(
                    user.getId(),
                    user.getName(),
                    user.getEmail(),
                    user.getPhone(),
                    user.getAvatar(),
                    user.getRole()
            );
        }
    }
}
