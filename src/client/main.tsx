import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, Navigate, RouterProvider } from 'react-router'
import './index.css'
import { AccountsPage } from './features/accounts/AccountsPage.tsx'
import { DashboardPage } from './features/dashboard/DashboardPage.tsx'
import { ExportPage } from './features/export/ExportPage.tsx'
import { PrintPage } from './features/export/PrintPage.tsx'
import { ImportPage } from './features/import/ImportPage.tsx'
import { SettingsPage } from './features/settings/SettingsPage.tsx'
import { AddPage } from './features/transactions/AddPage.tsx'
import { EditPage } from './features/transactions/EditPage.tsx'
import { GroupEditPage } from './features/transactions/GroupEditPage.tsx'
import { TransactionsPage } from './features/transactions/TransactionsPage.tsx'
import { AppShell } from './layout/AppShell.tsx'
import { ApiError } from './lib/api.ts'
import { setupInstall } from './lib/install.ts'
import { ToastProvider } from './ui/ToastProvider.tsx'

const router = createBrowserRouter([
  {
    element: <AppShell />,
    children: [
      { path: '/', element: <DashboardPage /> },
      { path: '/transactions', element: <TransactionsPage /> },
      { path: '/accounts', element: <AccountsPage /> },
      { path: '/settings', element: <SettingsPage /> },
      { path: '/add', element: <AddPage /> },
      { path: '/transactions/:id/edit', element: <EditPage /> },
      { path: '/groups/:id/edit', element: <GroupEditPage /> },
      { path: '/export', element: <ExportPage /> },
      { path: '/import', element: <ImportPage /> },
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
  // outside the shell: no sidebar or tab bar in the printed PDF
  { path: '/export/print', element: <PrintPage /> },
])

// No polling: free-tier limits (docs/architecture.md). Data refreshes after our own writes.
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      staleTime: 60_000,
      // Offline (status 0) or a 4xx won't fix itself by retrying; data reloads when the connection is back.
      retry: (failures, error) => !(error instanceof ApiError && (error.status === 0 || error.status < 500)) && failures < 2,
    },
  },
})

setupInstall()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </QueryClientProvider>
  </StrictMode>,
)
