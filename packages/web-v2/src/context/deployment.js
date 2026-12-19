import { createContext, useContext } from 'react';

export function deploymentFromMeta(meta) {
  const cloud = meta?.cloudMode === true;
  return {
    cloud,
    community: meta?.cloudMode === false,
    billing: cloud && meta.billingEnabled === true,
  };
}

export const Deployment = createContext(deploymentFromMeta(null));
export const useDeployment = () => useContext(Deployment);

export function hasBetaAccess(user, deployment) {
  return Boolean(
    user?.id && (deployment.community || (deployment.cloud && user.entitlements?.access?.v2_beta === true)),
  );
}

export function hasLiveLogs(user, deployment) {
  const plan = user?.normalized_plan || user?.plan;
  return Boolean(
    user?.id &&
    (deployment.community ||
      (deployment.cloud &&
        (user.entitlements?.features?.live_visitor_logs ?? ['pro', 'max', 'enterprise'].includes(plan)))),
  );
}

export function visibleNotification(item, cloud) {
  return cloud || !['usage', 'billing', 'subscription', 'quota'].includes(item?.type);
}
