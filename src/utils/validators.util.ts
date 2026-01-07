export class Validators {
  // ✅ Validate Indian phone number (accepts +91, 91, or 10 digits)
  static isValidPhone(phone: string): boolean {
    if (!phone || typeof phone !== 'string') {
      return false;
    }

    // Remove spaces and dashes
    const cleaned = phone.replace(/[\s-]/g, '');

    // Accept formats:
    // +911234567890 (with +91)
    // 911234567890 (with 91)
    // 1234567890 (without country code)
    const phoneRegex = /^(\+91|91)?[6-9]\d{9}$/;

    return phoneRegex.test(cleaned);
  }

  // ✅ Normalize phone to +91XXXXXXXXXX format
  static normalizePhone(phone: string): string {
    const cleaned = phone.replace(/[\s-]/g, '');

    // If already has +91
    if (cleaned.startsWith('+91')) {
      return cleaned;
    }

    // If has 91 prefix
    if (cleaned.startsWith('91') && cleaned.length === 12) {
      return `+${cleaned}`;
    }

    // If just 10 digits
    if (cleaned.length === 10) {
      return `+91${cleaned}`;
    }

    return cleaned;
  }

  // ✅ Sanitize phone (backward compatibility)
  static sanitizePhone(phone: string): string {
    return this.normalizePhone(phone);
  }

  // Extract 10-digit phone without country code
  static extractPhoneDigits(phone: string): string {
    const cleaned = phone.replace(/[\s-]/g, '');

    // Remove +91 or 91 prefix
    if (cleaned.startsWith('+91')) {
      return cleaned.substring(3);
    }

    if (cleaned.startsWith('91') && cleaned.length === 12) {
      return cleaned.substring(2);
    }

    return cleaned;
  }

  static isValidEmail(email: string): boolean {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email);
  }

  static isValidPassword(password: string): boolean {
    return password.length >= 8;
  }

  static isValidName(name: string): boolean {
    return name.length >= 2 && /^[a-zA-Z\s]+$/.test(name);
  }

  static isValidAddress(address: string): boolean {
    return address.length >= 10;
  }

  static isValidAadhaar(aadhaar: string): boolean {
    const cleaned = aadhaar.replace(/\s/g, '');
    return /^\d{12}$/.test(cleaned);
  }

  static isValidPAN(pan: string): boolean {
    const cleaned = pan.toUpperCase().replace(/\s/g, '');
    return /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(cleaned);
  }

  static isValidPincode(pincode: string): boolean {
    return /^\d{6}$/.test(pincode);
  }

  static isStrongPassword(password: string): boolean {
    const hasUpperCase = /[A-Z]/.test(password);
    const hasLowerCase = /[a-z]/.test(password);
    const hasNumbers = /\d/.test(password);
    const hasSpecialChar = /[!@#$%^&*(),.?":{}|<>]/.test(password);

    return password.length >= 8 && hasUpperCase && hasLowerCase && hasNumbers && hasSpecialChar;
  }
}