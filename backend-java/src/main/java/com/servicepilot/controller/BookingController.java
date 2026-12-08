package com.servicepilot.controller;

import com.servicepilot.dto.BookingDtos.BookingRequest;
import com.servicepilot.dto.BookingDtos.RatingRequest;
import com.servicepilot.dto.BookingDtos.TrackingRequest;
import com.servicepilot.model.Booking;
import com.servicepilot.model.BookingStatus;
import com.servicepilot.repository.BookingRepository;
import jakarta.servlet.http.HttpSession;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Set;

@RestController
@RequestMapping("/api/bookings")
public class BookingController {

    private static final Map<BookingStatus, Set<BookingStatus>> ALLOWED_TRANSITIONS = Map.of(
            BookingStatus.PENDING, Set.of(BookingStatus.IN_PROGRESS, BookingStatus.CANCELLED),
            BookingStatus.IN_PROGRESS, Set.of(BookingStatus.COMPLETED, BookingStatus.CANCELLED),
            BookingStatus.COMPLETION_REQUESTED, Set.of(BookingStatus.COMPLETED, BookingStatus.IN_PROGRESS)
    );

    private final BookingRepository bookingRepository;

    public BookingController(BookingRepository bookingRepository) {
        this.bookingRepository = bookingRepository;
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public Booking createBooking(@Valid @RequestBody BookingRequest request, HttpSession session) {
        Long userId = requireUser(session);

        Booking booking = new Booking();
        booking.setUserId(userId);
        booking.setCustomerName(request.customerName().trim());
        booking.setEmail(request.email().trim().toLowerCase());
        booking.setPhone(request.phone().trim());
        booking.setService(request.service().trim());
        booking.setDate(request.date().trim());
        booking.setTimeSlot(request.timeSlot().trim());
        booking.setAddress(request.address().trim());
        booking.setDescription(request.description() == null ? null : request.description().trim());
        booking.setLatitude(request.latitude());
        booking.setLongitude(request.longitude());
        booking.setStatus(BookingStatus.PENDING);

        return bookingRepository.save(booking);
    }

    @GetMapping
    public List<Booking> listAllBookings(HttpSession session) {
        requireAdmin(session);
        return bookingRepository.findAllByOrderByCreatedAtDesc();
    }

    @GetMapping("/user/{userId}")
    public List<Booking> listUserBookings(@PathVariable Long userId, HttpSession session) {
        Long sessionUserId = requireUser(session);
        if (!sessionUserId.equals(userId) && !isAdmin(session)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Access denied.");
        }
        return bookingRepository.findByUserIdOrderByCreatedAtDesc(userId);
    }

    @PatchMapping("/{id}")
    public Booking updateBooking(
            @PathVariable Long id,
            @Valid @RequestBody BookingRequest request,
            HttpSession session
    ) {
        Long sessionUserId = requireUser(session);
        boolean admin = isAdmin(session);

        Booking booking = findBooking(id);
        if (!admin && !booking.getUserId().equals(sessionUserId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You cannot edit someone else's booking.");
        }
        if (!admin && booking.getStatus() != BookingStatus.PENDING) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Only pending bookings can be edited by customers.");
        }

        booking.setCustomerName(request.customerName().trim());
        if (admin) {
            booking.setEmail(request.email().trim().toLowerCase());
        }
        booking.setPhone(request.phone().trim());
        booking.setService(request.service().trim());
        booking.setDate(request.date().trim());
        booking.setTimeSlot(request.timeSlot().trim());
        booking.setAddress(request.address().trim());
        booking.setDescription(request.description() == null ? null : request.description().trim());
        booking.setLatitude(request.latitude());
        booking.setLongitude(request.longitude());

        return bookingRepository.save(booking);
    }

    @PatchMapping("/{id}/status")
    public Booking updateStatus(
            @PathVariable Long id,
            @RequestParam BookingStatus status,
            HttpSession session
    ) {
        requireAdmin(session);
        Booking booking = findBooking(id);

        Set<BookingStatus> allowed = ALLOWED_TRANSITIONS.getOrDefault(booking.getStatus(), Set.of());
        if (!allowed.contains(status)) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Cannot move booking from " + booking.getStatus() + " to " + status
            );
        }

        booking.setStatus(status);
        if (status == BookingStatus.COMPLETED) {
            booking.setCompletedAt(Instant.now());
            clearTracking(booking);
        } else if (status == BookingStatus.CANCELLED) {
            clearTracking(booking);
        }

        return bookingRepository.save(booking);
    }

    @PatchMapping("/{id}/completion-request")
    public Booking requestCompletion(@PathVariable Long id, HttpSession session) {
        Long sessionUserId = requireUser(session);
        Booking booking = findBooking(id);

        if (!booking.getUserId().equals(sessionUserId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Access denied.");
        }
        if (booking.getStatus() != BookingStatus.IN_PROGRESS) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Only in-progress bookings can be marked complete.");
        }

        booking.setStatus(BookingStatus.COMPLETION_REQUESTED);
        return bookingRepository.save(booking);
    }

    @PatchMapping("/{id}/rating")
    public Booking rateBooking(
            @PathVariable Long id,
            @Valid @RequestBody RatingRequest request,
            HttpSession session
    ) {
        Long sessionUserId = requireUser(session);
        Booking booking = findBooking(id);

        if (!booking.getUserId().equals(sessionUserId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Access denied.");
        }
        if (booking.getStatus() != BookingStatus.COMPLETED) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Only completed bookings can be rated.");
        }

        booking.setRating(request.rating());
        booking.setReviewComment(request.reviewComment() == null ? null : request.reviewComment().trim());
        return bookingRepository.save(booking);
    }

    @PatchMapping("/{id}/tracking")
    public Booking updateTracking(
            @PathVariable Long id,
            @Valid @RequestBody TrackingRequest request,
            HttpSession session
    ) {
        requireAdmin(session);
        Booking booking = findBooking(id);
        if (booking.getStatus() == BookingStatus.COMPLETED || booking.getStatus() == BookingStatus.CANCELLED) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Cannot share location for closed bookings.");
        }

        booking.setProviderTrackingActive(true);
        booking.setProviderLatitude(request.latitude());
        booking.setProviderLongitude(request.longitude());
        booking.setProviderLocationUpdatedAt(Instant.now());
        return bookingRepository.save(booking);
    }

    @DeleteMapping("/{id}/tracking")
    public Booking stopTracking(@PathVariable Long id, HttpSession session) {
        requireAdmin(session);
        Booking booking = findBooking(id);
        clearTracking(booking);
        return bookingRepository.save(booking);
    }

    private Booking findBooking(Long id) {
        return bookingRepository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Booking not found."));
    }

    private void clearTracking(Booking booking) {
        booking.setProviderTrackingActive(false);
        booking.setProviderLatitude(null);
        booking.setProviderLongitude(null);
        booking.setProviderLocationUpdatedAt(null);
    }

    private Long requireUser(HttpSession session) {
        Long userId = (Long) session.getAttribute(AuthController.SESSION_USER_ID);
        if (userId == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Please sign in first.");
        }
        return userId;
    }

    private boolean isAdmin(HttpSession session) {
        return "ADMIN".equalsIgnoreCase((String) session.getAttribute(AuthController.SESSION_USER_ROLE));
    }

    private void requireAdmin(HttpSession session) {
        requireUser(session);
        if (!isAdmin(session)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Admin access required.");
        }
    }
}
