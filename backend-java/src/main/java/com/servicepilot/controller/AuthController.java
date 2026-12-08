package com.servicepilot.controller;

import com.servicepilot.dto.AuthDtos.LoginRequest;
import com.servicepilot.dto.AuthDtos.ProfileUpdateRequest;
import com.servicepilot.dto.AuthDtos.SignupRequest;
import com.servicepilot.dto.AuthDtos.UserResponse;
import com.servicepilot.model.User;
import com.servicepilot.repository.UserRepository;
import jakarta.servlet.http.HttpSession;
import jakarta.validation.Valid;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/auth")
public class AuthController {

    public static final String SESSION_USER_ID = "SERVICEPILOT_USER_ID";
    public static final String SESSION_USER_ROLE = "SERVICEPILOT_USER_ROLE";

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;

    @Value("${servicepilot.admin.email:}")
    private String configuredAdminEmail;

    public AuthController(UserRepository userRepository, PasswordEncoder passwordEncoder) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
    }

    @PostMapping("/signup")
    @ResponseStatus(HttpStatus.CREATED)
    public UserResponse signup(@Valid @RequestBody SignupRequest request, HttpSession session) {
        String email = request.email().trim().toLowerCase();
        if (userRepository.existsByEmailIgnoreCase(email)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "An account with this email already exists.");
        }

        User user = new User();
        user.setName(request.name().trim());
        user.setEmail(email);
        user.setPasswordHash(passwordEncoder.encode(request.password()));
        user.setRole("USER");

        User saved = userRepository.save(user);
        session.setAttribute(SESSION_USER_ID, saved.getId());
        session.setAttribute(SESSION_USER_ROLE, saved.getRole());
        return UserResponse.from(saved);
    }

    @PostMapping("/login")
    public UserResponse login(@Valid @RequestBody LoginRequest request, HttpSession session) {
        String email = request.email().trim().toLowerCase();
        User user = userRepository.findByEmailIgnoreCase(email)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Invalid email or password."));

        if ("ADMIN".equalsIgnoreCase(user.getRole())) {
            String adminEmail = configuredAdminEmail == null ? "" : configuredAdminEmail.trim().toLowerCase();
            if (adminEmail.isEmpty() || !adminEmail.equals(email)) {
                throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Admin sign-in is currently disabled.");
            }
        }

        if (!passwordEncoder.matches(request.password(), user.getPasswordHash())) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Invalid email or password.");
        }

        session.setAttribute(SESSION_USER_ID, user.getId());
        session.setAttribute(SESSION_USER_ROLE, user.getRole());
        return UserResponse.from(user);
    }

    @PostMapping("/logout")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void logout(HttpSession session) {
        session.invalidate();
    }

    @GetMapping("/me")
    public UserResponse me(HttpSession session) {
        Long userId = (Long) session.getAttribute(SESSION_USER_ID);
        if (userId == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Not signed in.");
        }
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Session user not found."));
        return UserResponse.from(user);
    }

    @PatchMapping("/{id}/profile")
    public UserResponse updateProfile(
            @PathVariable Long id,
            @Valid @RequestBody ProfileUpdateRequest request,
            HttpSession session
    ) {
        Long sessionUserId = (Long) session.getAttribute(SESSION_USER_ID);
        String role = (String) session.getAttribute(SESSION_USER_ROLE);
        if (sessionUserId == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Please sign in first.");
        }
        if (!sessionUserId.equals(id) && !"ADMIN".equalsIgnoreCase(role)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You can only edit your own profile.");
        }

        User user = userRepository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "User not found."));

        user.setName(request.name().trim());
        user.setPhone(request.phone() == null ? null : request.phone().trim());
        if (request.avatar() != null && !request.avatar().isBlank()) {
            if (request.avatar().length() > 4_500_000) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Profile image is too large.");
            }
            user.setAvatar(request.avatar());
        }

        return UserResponse.from(userRepository.save(user));
    }
}
