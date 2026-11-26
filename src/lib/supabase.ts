import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL?.trim() ?? ''
const key = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim() ?? ''

export const supabaseUrl = url
export const hasSupabaseUrl = url.startsWith('https://') && url.includes('.supabase.co')
export const isSupabaseConfigured = hasSupabaseUrl && key.length > 20

export const supabase = isSupabaseConfigured
  ? createClient(url, key, {
      auth: {
        flowType: 'pkce',
        detectSessionInUrl: true,
        persistSession: true,
        autoRefreshToken: true,
      },
    })
  : null

export function client() {
  if (!supabase) throw new Error('Supabase is not configured yet')
  return supabase
}
