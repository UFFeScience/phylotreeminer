import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { notification, Progress, Alert} from 'antd';

const NotificationContext = createContext();

/** Tempo até uma notificação persistente que chegou ao fim sair sozinha (G-02). */
const AUTO_DISPENSA_MS = 8000;

let contador = 0;
/**
 * Id único. `Date.now()` colide quando duas notificações nascem no mesmo
 * milissegundo (chave React duplicada, e a segunda sobrescrevia a primeira).
 */
const novoIdDeNotificacao = () =>
  typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : `notificacao-${Date.now()}-${(contador += 1)}`;

export const useNotification = () => {
  const context = useContext(NotificationContext);
  if (!context) {
    return {
      addNotification: (config) => {
        notification[config.type || 'info']({
          message: config.message,
          description: config.description,
          duration: config.duration || 4.5,
        });
        return 'fallback-id';
      },
      updateNotification: () => {},
      removeNotification: () => {},
      notifications: []
    };
  }
  return context;
};

export const NotificationProvider = ({ children }) => {
  const [notifications, setNotifications] = useState([]);
  const temporizadores = useRef(new Map());

  useEffect(() => {
    const ativos = temporizadores.current;
    return () => ativos.forEach((t) => clearTimeout(t));
  }, []);

  const removeNotification = (id) => {
    clearTimeout(temporizadores.current.get(id));
    temporizadores.current.delete(id);
    setNotifications(prev => prev.filter(notif => notif.id !== id));
  };

  const addNotification = (notificationConfig) => {
    const id = novoIdDeNotificacao();

    // Só entra na lista fixa o que tem estado a acompanhar: progresso, ou uma
    // notificação persistente (`duration: 0`) que o chamador vai atualizar.
    // Antes TODA notificação entrava, nunca saía (vazava um nó de DOM por
    // chamada) e ainda aparecia duas vezes: na lista e no `notification` do
    // antd (G-02, F-6).
    if (notificationConfig.showProgress || notificationConfig.duration === 0) {
      setNotifications(prev => [...prev, { id, ...notificationConfig }]);
      return id;
    }

    notification[notificationConfig.type || 'info']({
      // Mesma `key` = a mesma notificação: repetir o aviso (um efeito que roda
      // duas vezes em desenvolvimento, uma nova tentativa) o atualiza em vez
      // de empilhar outro igual.
      key: notificationConfig.key ?? (typeof notificationConfig.message === 'string' ? notificationConfig.message : id),
      message: notificationConfig.message,
      description: notificationConfig.description,
      duration: notificationConfig.duration || 4.5,
    });

    return id;
  };

  const updateNotification = (id, updates) => {
    setNotifications(prev => 
      prev.map(notif => 
        notif.id === id ? { ...notif, ...updates } : notif
      )
    );
    // Uma notificação persistente que chegou ao fim (sucesso, erro ou 100%)
    // sai sozinha; o usuário pode fechá-la antes.
    const terminou =
      updates.type === 'success' || updates.type === 'error' || updates.progress >= 100;
    if (terminou) {
      clearTimeout(temporizadores.current.get(id));
      temporizadores.current.set(id, setTimeout(() => removeNotification(id), AUTO_DISPENSA_MS));
    }
  };

  const value = {
    notifications,
    addNotification,
    updateNotification,
    removeNotification
  };

  return (
    <NotificationContext.Provider value={value}>
      {children}
      <GlobalNotificationCenter />
    </NotificationContext.Provider>
  );
};

const GlobalNotificationCenter = () => {
  const { notifications, removeNotification } = useNotification();
  
  return (
    <div style={{
      position: 'fixed',
      top: 20,
      right: 20,
      zIndex: 1000,
      maxWidth: 400
    }}>
      {notifications.map(notif => (
        <div key={notif.id} style={{ marginBottom: 10 }}>
          <Notification
            {...notif}
            onClose={() => removeNotification(notif.id)}
          />
        </div>
      ))}
    </div>
  );
};

const Notification = ({ 
  type = 'info', 
  message, 
  description, 
  progress, 
  showProgress,
  onClose 
}) => {
  const alertProps = {
    [type]: true,
    message,
    description: showProgress ? (
      <div>
        <p>{description}</p>
        <Progress 
          percent={progress} 
          status={type === 'error' ? 'exception' : 'active'} 
          size="small" 
        />
      </div>
    ) : description,
    style: { minWidth: 300 },
    closable: true,
    onClose,
    showIcon: true
  };

  return <Alert {...alertProps} />;
};