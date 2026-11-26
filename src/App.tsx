import { Navigate, Route, Routes } from 'react-router-dom'
import { RequireAuth } from './components/RequireAuth'
import { SetupScreen } from './components/SetupScreen'
import { isSupabaseConfigured } from './lib/supabase'
import { GroupPage } from './pages/GroupPage'
import { GroupsPage } from './pages/GroupsPage'
import { JoinPage } from './pages/JoinPage'
import { ListingPage } from './pages/ListingPage'
import { LoginPage } from './pages/LoginPage'

export default function App() {
  if (!isSupabaseConfigured) return <SetupScreen />
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/join/:code" element={<JoinPage />} />
      <Route element={<RequireAuth />}>
        <Route path="/" element={<GroupsPage />} />
        <Route path="/g/:groupId" element={<GroupPage />} />
        <Route path="/g/:groupId/l/:listingId" element={<ListingPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
