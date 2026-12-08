function diagnoseIssue(rawMessage) {
  const text = String(rawMessage || "").toLowerCase();
  const hasAny = (...terms) => terms.some((t) => text.includes(t));

  if (hasAny("electric", "light", "fan", "wiring", "switch", "spark", "mcb", "short circuit")) {
    return {
      reply: "⚡ Safety first: if you notice sparks or a burning smell, switch off the main MCB immediately. Book our Electrical service starting from ₹299.",
      recommendedService: "Electrical",
      estimatedPrice: "₹299"
    };
  }
  if (hasAny("pipe", "tap", "leak", "plumb", "water", "sink", "drain", "flush")) {
    return {
      reply: "🔧 Shut off the nearest angle valve to minimize water loss. Our Plumbing specialists handle leaks, taps & pipes starting from ₹249.",
      recommendedService: "Plumbing",
      estimatedPrice: "₹249"
    };
  }
  if (hasAny("clean", "kitchen", "bathroom", "sofa", "deep clean", "dust")) {
    return {
      reply: "🧹 Our Home Cleaning team provides deep kitchen, bathroom, and full-home sanitization starting from ₹499.",
      recommendedService: "Home Cleaning",
      estimatedPrice: "₹499"
    };
  }
  if (hasAny("ac", "cool", "air conditioner", "filter", "thermostat", "compressor")) {
    return {
      reply: "❄ Turn off the AC if ice forms on the indoor coils. Book AC Repair starting from ₹399 for servicing, filter cleaning & cooling checks.",
      recommendedService: "AC Repair",
      estimatedPrice: "₹399"
    };
  }
  if (hasAny("paint", "wall", "damp", "putty", "ceiling")) {
    return {
      reply: "🎨 Our Painting specialists fix damp patches, wall putty, and interior/exterior finishes starting from ₹499.",
      recommendedService: "Painting",
      estimatedPrice: "₹499"
    };
  }
  if (hasAny("fridge", "refrigerator", "washing", "microwave", "appliance", "geyser", "oven")) {
    return {
      reply: "🛠 Unplug the malfunctioning unit before inspection. Book Appliance Repair starting from ₹349.",
      recommendedService: "Appliance Repair",
      estimatedPrice: "₹349"
    };
  }
  if (hasAny("price", "cost", "rate", "charge", "how much")) {
    return {
      reply: "Starting visit prices: Electrical ₹299 · Plumbing ₹249 · Appliance Repair ₹349 · AC Repair ₹399 · Home Cleaning ₹499 · Painting ₹499.",
      recommendedService: null,
      estimatedPrice: null
    };
  }

  return {
    reply: "I can diagnose Electrical, Plumbing, Home Cleaning, AC Repair, Painting, and Appliance Repair issues. Tell me what symptom you're seeing!",
    recommendedService: null,
    estimatedPrice: null
  };
}

module.exports = { diagnoseIssue };
