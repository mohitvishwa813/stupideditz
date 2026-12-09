import { UserProfile, ValidatedCoupon } from '../types';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api/auth';

export class ApiService {
  // Send OTP for Registration
  static async sendRegisterOtp(email: string, name: string): Promise<{ success: boolean; message: string; devOtp?: string }> {
    try {
      const res = await fetch(`${API_BASE_URL}/send-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, name }),
      });
      const data = await res.json();
      return data;
    } catch (err) {
      console.error('ApiService.sendRegisterOtp error:', err);
      return { success: false, message: 'Could not connect to authentication server.' };
    }
  }

  // Verify OTP & Register New Student
  static async verifyAndRegister(
    fullName: string,
    phone: string,
    email: string,
    password: string,
    otp: string,
    country: string = ''
  ): Promise<{ success: boolean; message: string; user?: UserProfile; token?: string }> {
    try {
      const res = await fetch(`${API_BASE_URL}/verify-otp-register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fullName, phone, country, email, password, otp }),
      });
      const data = await res.json();
      return data;
    } catch (err) {
      console.error('ApiService.verifyAndRegister error:', err);
      return { success: false, message: 'Server connection error during registration.' };
    }
  }

  // User Sign In / Login
  static async loginUser(email: string, password: string): Promise<{ success: boolean; message?: string; user?: UserProfile; token?: string }> {
    try {
      const res = await fetch(`${API_BASE_URL}/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      return data;
    } catch (err) {
      console.error('ApiService.loginUser error:', err);
      return { success: false, message: 'Server connection error during sign in.' };
    }
  }

  // Send Forgot Password Reset OTP
  static async sendForgotOtp(email: string): Promise<{ success: boolean; message: string; devOtp?: string }> {
    try {
      const res = await fetch(`${API_BASE_URL}/send-forgot-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const data = await res.json();
      return data;
    } catch (err) {
      console.error('ApiService.sendForgotOtp error:', err);
      return { success: false, message: 'Could not connect to authentication server.' };
    }
  }

  // Reset Password with OTP
  static async resetPassword(email: string, otp: string, newPassword: string): Promise<{ success: boolean; message: string }> {
    try {
      const res = await fetch(`${API_BASE_URL}/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, otp, newPassword }),
      });
      const data = await res.json();
      return data;
    } catch (err) {
      console.error('ApiService.resetPassword error:', err);
      return { success: false, message: 'Server connection error during password reset.' };
    }
  }

  // ----------------------------------------------------------------------
  // PAYMENT INTEGRATION (RAZORPAY)
  // ----------------------------------------------------------------------
  
  static async validateCoupon(
    code: string,
    itemType: 'all' | 'course' | 'bundle' | 'asset',
    amount: number
  ): Promise<{ success: boolean; message?: string; coupon?: ValidatedCoupon }> {
    try {
      const paymentBaseUrl = API_BASE_URL.replace('/auth', '');
      const res = await fetch(`${paymentBaseUrl}/payment/validate-coupon`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, itemType, amount }),
      });
      return await res.json();
    } catch (err) {
      console.error('ApiService.validateCoupon error:', err);
      return { success: false, message: 'Could not reach server to validate coupon.' };
    }
  }

  static async createPaymentOrder(
    amount: number,
    itemType: string,
    itemId: string,
    userId: string,
    couponCode?: string
  ): Promise<{ success: boolean; orderId?: string; amount?: number; currency?: string; message?: string }> {
    try {
      const paymentBaseUrl = API_BASE_URL.replace('/auth', '');
      const res = await fetch(`${paymentBaseUrl}/payment/create-order`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount, itemType, itemId, userId, couponCode }),
      });
      return await res.json();
    } catch (err) {
      console.error('ApiService.createPaymentOrder error:', err);
      return { success: false, message: 'Server connection error during payment initialization.' };
    }
  }

  static async verifyPaymentSignature(paymentData: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string; userId: string }): Promise<{ success: boolean; message: string }> {
    try {
      const paymentBaseUrl = API_BASE_URL.replace('/auth', '');
      const res = await fetch(`${paymentBaseUrl}/payment/verify-signature`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(paymentData),
      });
      return await res.json();
    } catch (err) {
      console.error('ApiService.verifyPaymentSignature error:', err);
      return { success: false, message: 'Server connection error during payment verification.' };
    }
  }
}
