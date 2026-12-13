import React, { createContext, useContext, useState, useRef } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertCircle, CheckCircle, Info, HelpCircle } from '@/components/VadivamIcons';

interface AlertConfirmContextType {
  showAlert: (title: string, message: string, type?: 'info' | 'success' | 'warning' | 'error') => Promise<void>;
  showConfirm: (title: string, message: string, options?: { confirmText?: string; cancelText?: string; isDestructive?: boolean }) => Promise<boolean>;
}

const AlertConfirmContext = createContext<AlertConfirmContextType | undefined>(undefined);

export function useAlertConfirm() {
  const context = useContext(AlertConfirmContext);
  if (!context) {
    throw new Error('useAlertConfirm must be used within an AlertConfirmProvider');
  }
  return context;
}

export function AlertConfirmProvider({ children }: { children: React.ReactNode }) {
  const [isOpen, setIsOpen] = useState(false);
  const [modalType, setModalType] = useState<'alert' | 'confirm'>('alert');
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [alertType, setAlertType] = useState<'info' | 'success' | 'warning' | 'error'>('info');
  const [confirmText, setConfirmText] = useState('OK');
  const [cancelText, setCancelText] = useState('Batal');
  const [isDestructive, setIsDestructive] = useState(false);

  const resolveRef = useRef<((value: any) => void) | null>(null);

  const showAlert = (
    titleStr: string,
    messageStr: string,
    typeVal: 'info' | 'success' | 'warning' | 'error' = 'info'
  ): Promise<void> => {
    return new Promise<void>((resolve) => {
      resolveRef.current = resolve;
      setTitle(titleStr);
      setMessage(messageStr);
      setAlertType(typeVal);
      setModalType('alert');
      setIsOpen(true);
    });
  };

  const showConfirm = (
    titleStr: string,
    messageStr: string,
    options?: { confirmText?: string; cancelText?: string; isDestructive?: boolean }
  ): Promise<boolean> => {
    return new Promise<boolean>((resolve) => {
      resolveRef.current = resolve;
      setTitle(titleStr);
      setMessage(messageStr);
      setConfirmText(options?.confirmText || 'Ya, Lanjutkan');
      setCancelText(options?.cancelText || 'Batal');
      setIsDestructive(options?.isDestructive || false);
      setModalType('confirm');
      setIsOpen(true);
    });
  };

  const handleConfirm = () => {
    setIsOpen(false);
    if (resolveRef.current) {
      if (modalType === 'confirm') {
        resolveRef.current(true);
      } else {
        resolveRef.current(undefined);
      }
      resolveRef.current = null;
    }
  };

  const handleCancel = () => {
    setIsOpen(false);
    if (resolveRef.current) {
      if (modalType === 'confirm') {
        resolveRef.current(false);
      } else {
        resolveRef.current(undefined);
      }
      resolveRef.current = null;
    }
  };

  const getIcon = () => {
    if (modalType === 'confirm') {
      return (
        <div className={`w-16 h-16 rounded-full flex items-center justify-center mb-4 ${
          isDestructive ? 'bg-red-100 text-red-600' : 'bg-purple-100 text-purple-600'
        }`}>
          <HelpCircle className="w-8 h-8" />
        </div>
      );
    }
    switch (alertType) {
      case 'success':
        return (
          <div className="w-16 h-16 bg-emerald-100 rounded-full flex items-center justify-center text-emerald-600 mb-4">
            <CheckCircle className="w-8 h-8" />
          </div>
        );
      case 'error':
        return (
          <div className="w-16 h-16 bg-red-100 rounded-full flex items-center justify-center text-red-600 mb-4">
            <AlertCircle className="w-8 h-8" />
          </div>
        );
      case 'warning':
        return (
          <div className="w-16 h-16 bg-amber-100 rounded-full flex items-center justify-center text-amber-600 mb-4">
            <AlertCircle className="w-8 h-8" />
          </div>
        );
      default:
        return (
          <div className="w-16 h-16 bg-blue-100 rounded-full flex items-center justify-center text-blue-600 mb-4">
            <Info className="w-8 h-8" />
          </div>
        );
    }
  };

  return (
    <AlertConfirmContext.Provider value={{ showAlert, showConfirm }}>
      {children}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            key="alert-confirm-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
            className="ios-motion-managed fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.88, y: 24 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.92, y: 16 }}
              transition={{ type: 'spring', stiffness: 420, damping: 32, mass: 0.8 }}
              className="bg-white rounded-3xl shadow-2xl border border-purple-100 max-w-sm w-full p-6 flex flex-col items-center will-change-transform"
            >
              {getIcon()}
              <h3 className="text-xl font-extrabold text-[#2E0B85] text-center mb-2 leading-tight">
                {title}
              </h3>
              <p className="text-sm text-slate-600 text-center mb-6 whitespace-pre-line leading-relaxed">
                {message}
              </p>
              <div className="w-full flex gap-3">
                {modalType === 'confirm' ? (
                  <>
                    <button
                      type="button"
                      onClick={handleCancel}
                      className="flex-1 py-3 px-4 border border-gray-200 hover:bg-slate-50 text-gray-700 font-bold rounded-xl transition-all duration-200 active:scale-[0.98] text-sm cursor-pointer"
                    >
                      {cancelText}
                    </button>
                    <button
                      type="button"
                      onClick={handleConfirm}
                      className={`flex-1 py-3 px-4 text-white font-bold rounded-xl transition-all duration-200 active:scale-[0.98] text-sm shadow-md cursor-pointer ${
                        isDestructive
                          ? 'bg-red-600 hover:bg-red-700 shadow-red-100'
                          : 'bg-[#5A29D6] hover:bg-[#4C1D95] shadow-purple-100'
                      }`}
                    >
                      {confirmText}
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={handleConfirm}
                    className="w-full py-3 px-4 bg-[#5A29D6] hover:bg-[#4C1D95] text-white font-bold rounded-xl transition-all duration-200 active:scale-[0.98] text-sm shadow-md shadow-purple-100 cursor-pointer"
                  >
                    OK
                  </button>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </AlertConfirmContext.Provider>
  );
}
