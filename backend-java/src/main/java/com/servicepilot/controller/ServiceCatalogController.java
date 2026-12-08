package com.servicepilot.controller;

import com.servicepilot.model.Booking;
import com.servicepilot.repository.BookingRepository;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api")
public class ServiceCatalogController {

    private final BookingRepository bookingRepository;

    public ServiceCatalogController(BookingRepository bookingRepository) {
        this.bookingRepository = bookingRepository;
    }

    public record ServiceItem(String name, String icon, String price, int basePrice, double rating, String description) {}

    @GetMapping("/health")
    public Map<String, String> health() {
        return Map.of("status", "ok", "backend", "java-spring-boot");
    }

    @GetMapping("/services")
    public List<ServiceItem> listServices() {
        List<Map<String, Object>> defaults = List.of(
                Map.of("name", "Electrical", "icon", "⚡", "price", "₹299", "basePrice", 299, "description", "Switches, wiring, fans, MCB panels and lighting repairs."),
                Map.of("name", "Plumbing", "icon", "🔧", "price", "₹249", "basePrice", 249, "description", "Leaks, taps, pipes, drainage and bathroom fittings."),
                Map.of("name", "Home Cleaning", "icon", "🧹", "price", "₹499", "basePrice", 499, "description", "Deep cleaning for kitchens, bathrooms, sofas and homes."),
                Map.of("name", "AC Repair", "icon", "❄", "price", "₹399", "basePrice", 399, "description", "Servicing, filter cleaning, gas check and cooling problems."),
                Map.of("name", "Painting", "icon", "🎨", "price", "₹499", "basePrice", 499, "description", "Interior painting, waterproofing, touch-ups and wall care."),
                Map.of("name", "Appliance Repair", "icon", "🛠", "price", "₹349", "basePrice", 349, "description", "Repair support for refrigerators, washing machines & microwaves.")
        );

        return defaults.stream().map(item -> {
            String name = (String) item.get("name");
            List<Booking> rated = bookingRepository.findByServiceAndRatingIsNotNull(name);
            double avg = rated.isEmpty()
                    ? 4.9
                    : Math.round((rated.stream().mapToInt(Booking::getRating).average().orElse(4.9)) * 10.0) / 10.0;

            return new ServiceItem(
                    name,
                    (String) item.get("icon"),
                    (String) item.get("price"),
                    (Integer) item.get("basePrice"),
                    avg,
                    (String) item.get("description")
            );
        }).toList();
    }
}
