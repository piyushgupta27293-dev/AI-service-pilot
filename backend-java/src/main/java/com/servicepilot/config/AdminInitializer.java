package com.servicepilot.config;

import com.servicepilot.model.User;
import com.servicepilot.repository.UserRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.CommandLineRunner;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;

@Component
public class AdminInitializer implements CommandLineRunner {

    private static final Logger log = LoggerFactory.getLogger(AdminInitializer.class);

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;

    @Value("${servicepilot.admin.email:}")
    private String adminEmail;

    @Value("${servicepilot.admin.password:}")
    private String adminPassword;

    public AdminInitializer(UserRepository userRepository, PasswordEncoder passwordEncoder) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
    }

    @Override
    public void run(String... args) {
        String email = adminEmail == null ? "" : adminEmail.trim().toLowerCase();
        String password = adminPassword == null ? "" : adminPassword;

        if (email.isEmpty() || password.isEmpty()) {
            log.info("Admin sign-in is disabled until SERVICEPILOT_ADMIN_EMAIL and SERVICEPILOT_ADMIN_PASSWORD are configured.");
            return;
        }
        if (password.length() < 12) {
            log.warn("SERVICEPILOT_ADMIN_PASSWORD is shorter than 12 characters. Please use a stronger password in production.");
        }

        User admin = userRepository.findByEmailIgnoreCase(email).orElseGet(User::new);
        admin.setName(admin.getName() == null ? "ServicePilot Admin" : admin.getName());
        admin.setEmail(email);
        admin.setRole("ADMIN");
        admin.setPasswordHash(passwordEncoder.encode(password));
        userRepository.save(admin);
        log.info("Configured ServicePilot admin account for {}", email);
    }
}
