export class Validators {
  static isValidPhone(phone: string): boolean {
    // Indian phone number validation: +91 followed by 10 digits starting with 6-9
    const phoneRegex = /^\+91[6-9]\d{9}$/;
    return phoneRegex.test(phone);
  }

  static isValidEmail(email: string): boolean {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email);
  }

  static sanitizePhone(phone: string): string {
    // Remove spaces and ensure +91 prefix
    let cleaned = phone.replace(/\s/g, '');
    if (!cleaned.startsWith('+91')) {
      cleaned = '+91' + cleaned;
    }
    return cleaned;
  }
}
