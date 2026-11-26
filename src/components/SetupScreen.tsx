import { hasSupabaseUrl, supabaseUrl } from '../lib/supabase'
import { useTitle } from '../lib/useTitle'

const SQL_EDITOR = 'https://supabase.com/dashboard/project/glcvaxahirupqctzjddq/sql/new'
const AUTH_URLS = 'https://supabase.com/dashboard/project/glcvaxahirupqctzjddq/auth/url-configuration'

export function SetupScreen() {
  useTitle('Set up')
  return (
    <div className="app">
      <main className="setup stack">
        <p className="logo">
          inspection<span className="logo-pal">pal</span>
        </p>
        <h1>One step from the first inspection.</h1>
        <p className="lede">
          Google sign-in is ready. The app still needs the database script and the public API key from your Supabase
          project.
        </p>
        <ol className="steps">
          <li className="step">
            <span className="step-no">1</span>
            <div>
              <h2>Run the database script</h2>
              <p>
                Open <code>supabase/schema.sql</code> in this project, copy the whole file, and run it in the{' '}
                <a href={SQL_EDITOR}>Supabase SQL editor</a>.
              </p>
            </div>
          </li>
          <li className="step">
            <span className="step-no">2</span>
            <div>
              <h2>Paste the browser key</h2>
              <p>
                In Supabase, go to Project Settings → API Keys. Copy the <strong>anon</strong> or{' '}
                <strong>publishable</strong> key. Leave the secret and service_role keys where they are.
              </p>
              <p>
                Put it in <code>.env.local</code>
                {hasSupabaseUrl ? (
                  <>
                    {' '}
                    next to the project URL that is already filled in (<code>{supabaseUrl}</code>).
                  </>
                ) : (
                  <>
                    {' '}
                    as <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code>. There is a template in{' '}
                    <code>.env.example</code>.
                  </>
                )}
              </p>
            </div>
          </li>
          <li className="step">
            <span className="step-no">3</span>
            <div>
              <h2>Restart the app</h2>
              <p>
                Stop <code>npm run dev</code> and start it again. Vite only reads <code>.env.local</code> at startup.
              </p>
            </div>
          </li>
          <li className="step">
            <span className="step-no">4</span>
            <div>
              <h2>Allow this address</h2>
              <p>
                In <a href={AUTH_URLS}>Authentication → URL configuration</a>, set the site URL to{' '}
                <code>http://localhost:5180</code> and add <code>http://localhost:5180/**</code> as a redirect URL.
                Port 5173 is already taken on this computer, so this app uses 5180. For a phone on the same Wi-Fi, also
                add the network address from the terminal, like <code>http://192.168…:5180/**</code>.
              </p>
            </div>
          </li>
        </ol>
      </main>
    </div>
  )
}
