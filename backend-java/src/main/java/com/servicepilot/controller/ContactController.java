package com.servicepilot.controller;

import com.servicepilot.dto.BookingDtos.ContactRequest;
import com.servicepilot.model.ContactMessage;
import com.servicepilot.repository.ContactMessageRepository;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/contact")
public class ContactController {

    private final ContactMessageRepository contactMessageRepository;

    public ContactController(ContactMessageRepository contactMessageRepository) {
        this.contactMessageRepository = contactMessageRepository;
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public ContactMessage submitContact(@Valid @RequestBody ContactRequest request) {
        ContactMessage message = new ContactMessage();
        message.setName(request.name().trim());
        message.setEmail(request.email().trim().toLowerCase());
        message.setSubject(request.subject().trim());
        message.setMessage(request.message().trim());
        return contactMessageRepository.save(message);
    }
}
