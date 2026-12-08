package com.servicepilot.service;

import com.servicepilot.dto.AiDtos.ChatResponse;
import org.springframework.stereotype.Service;

@Service
public class AiAssistantService {

    public ChatResponse diagnose(String rawMessage) {
        String text = rawMessage == null ? "" : rawMessage.toLowerCase();

        if (containsAny(text, "electric", "light", "fan", "wiring", "switch", "spark", "mcb", "short circuit")) {
            return new ChatResponse(
                    "⚡ Safety first: if you notice sparks or a burning smell, switch off the main MCB immediately. Book our Electrical service starting from ₹299.",
                    "Electrical",
                    "₹299"
            );
        }
        if (containsAny(text, "pipe", "tap", "leak", "plumb", "water", "sink", "drain", "flush")) {
            return new ChatResponse(
                    "🔧 Shut off the nearest angle valve to minimize water loss. Our Plumbing specialists handle leaks, taps & pipes starting from ₹249.",
                    "Plumbing",
                    "₹249"
            );
        }
        if (containsAny(text, "clean", "kitchen", "bathroom", "sofa", "deep clean", "dust")) {
            return new ChatResponse(
                    "🧹 Our Home Cleaning team provides deep kitchen, bathroom, and full-home sanitization starting from ₹499.",
                    "Home Cleaning",
                    "₹499"
            );
        }
        if (containsAny(text, "ac", "cool", "air conditioner", "filter", "thermostat", "compressor")) {
            return new ChatResponse(
                    "❄ Turn off the AC if ice forms on the indoor coils. Book AC Repair starting from ₹399 for servicing, filter cleaning & cooling checks.",
                    "AC Repair",
                    "₹399"
            );
        }
        if (containsAny(text, "paint", "wall", "damp", "putty", "ceiling")) {
            return new ChatResponse(
                    "🎨 Our Painting specialists fix damp patches, wall putty, and interior/exterior finishes starting from ₹499.",
                    "Painting",
                    "₹499"
            );
        }
        if (containsAny(text, "fridge", "refrigerator", "washing", "microwave", "appliance", "geyser", "oven")) {
            return new ChatResponse(
                    "🛠 Unplug the malfunctioning unit before inspection. Book Appliance Repair starting from ₹349.",
                    "Appliance Repair",
                    "₹349"
            );
        }
        if (containsAny(text, "price", "cost", "rate", "charge", "how much")) {
            return new ChatResponse(
                    "Starting visit prices: Electrical ₹299 · Plumbing ₹249 · Appliance Repair ₹349 · AC Repair ₹399 · Home Cleaning ₹499 · Painting ₹499.",
                    null,
                    null
            );
        }

        return new ChatResponse(
                "I can diagnose Electrical, Plumbing, Home Cleaning, AC Repair, Painting, and Appliance Repair issues. Tell me what symptom you're seeing!",
                null,
                null
        );
    }

    private boolean containsAny(String haystack, String... needles) {
        for (String needle : needles) {
            if (haystack.contains(needle)) return true;
        }
        return false;
    }
}
