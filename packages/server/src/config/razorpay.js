import env from './env.js';

const keyId = env.razorpayKeyId?.trim();
const keySecret = env.razorpayKeySecret?.trim();

let razorpayInstance = null;
if (env.deployment.billingEnabled && keyId && keySecret) {
  const { default: Razorpay } = await import('razorpay');
  razorpayInstance = new Razorpay({
    key_id: keyId,
    key_secret: keySecret,
  });
}

export const razorpay = razorpayInstance;

export default razorpay;
