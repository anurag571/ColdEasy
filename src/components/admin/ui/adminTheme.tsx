import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

const KEY = 'ce_admin_theme';
export type AdminTheme = 'light' | 'dark';

const AdminThemeContext = createContext<{ theme: AdminTheme; setTheme: (theme: AdminTheme) => void }>({
  theme: 'light',
  setTheme: () => undefined,
});

export function AdminThemeScope({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<AdminTheme>(() => {
    try {
      return localStorage.getItem(KEY) === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(KEY, theme);
    } catch {
      // Private mode can refuse localStorage.
    }
  }, [theme]);

  return (
    <AdminThemeContext.Provider value={{ theme, setTheme: setThemeState }}>
      <div className="admin-shell min-h-screen bg-sand text-ink" data-admin-theme={theme}>
        {children}
      </div>
    </AdminThemeContext.Provider>
  );
}

export function useAdminTheme() {
  return useContext(AdminThemeContext);
}
