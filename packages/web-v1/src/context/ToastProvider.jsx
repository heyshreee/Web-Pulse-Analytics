import { useState, useCallback } from 'react';
import Toast from '../components/Toast';

import { ToastContext } from './ToastContext';

export function ToastProvider({ children }) {
    const [toast, setToast] = useState(null);
    const [notificationSpotlight, setNotificationSpotlight] = useState(false);

    const showToast = useCallback((message, type = 'info', action = null) => {
        setToast({ message, type, action });
    }, []);

    const hideToast = useCallback(() => {
        setToast(null);
    }, []);

    const triggerNotificationSpotlight = useCallback((duration = 3000) => {
        setNotificationSpotlight(true);
        setTimeout(() => setNotificationSpotlight(false), duration);
    }, []);

    return (
        <ToastContext.Provider value={{ showToast, notificationSpotlight, triggerNotificationSpotlight }}>
            {children}
            {toast && (
                <Toast
                    message={toast.message}
                    type={toast.type}
                    action={toast.action}
                    onClose={hideToast}
                />
            )}
        </ToastContext.Provider>
    );
}
