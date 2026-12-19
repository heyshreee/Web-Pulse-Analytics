import { createContext, useContext } from 'react';

export function capabilities(meta) {
  const cloud = meta?.cloudMode === true;
  const billing = cloud && meta.billingEnabled === true;
  return {
    cloud,
    community: meta?.cloudMode === false,
    billing,
    promotions: billing && meta.promotionsEnabled === true,
  };
}

export const Deployment = createContext(capabilities(null));
export const useDeployment = () => useContext(Deployment);
export const canManageBilling = (deployment, user) => deployment.billing && user?.platformAdmin === true;
export const canUseTelegram = (deployment, usage) =>
  deployment.community ||
  (usage?.features?.telegram ?? ['pro', 'business', 'max', 'enterprise'].includes(usage?.plan));
