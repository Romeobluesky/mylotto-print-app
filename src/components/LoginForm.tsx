import { useState } from 'react';
import { Loader2, LogIn, Printer } from 'lucide-react';
import type { WinspotStatus } from '@shared/index';
import { TitleIcon } from '@/components/title-icon';
import logoUrl from '@/assets/winspot-ci.png';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ipc } from '@/ipc/client';

/**
 * WinSpot 로그인 화면 (앱 시작 화면)
 * onPrintOnly 를 넘기면, 서버를 쓸 수 없을 때 로그인 없이 인쇄만 하러 들어가는 버튼을 보여 준다.
 */
export function LoginForm({
  status,
  onLoggedIn,
  onPrintOnly,
}: {
  status: WinspotStatus;
  onLoggedIn: (s: WinspotStatus) => void;
  onPrintOnly?: () => void;
}) {
  const [serverUrl, setServerUrl] = useState(status.serverUrl);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [unavailable, setUnavailable] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username || !password) {
      setError('아이디와 비밀번호를 입력해 주세요.');
      return;
    }
    setBusy(true);
    setError('');
    setUnavailable(false);
    const r = await ipc.winspotLogin(serverUrl, username, password);
    setBusy(false);
    setPassword('');
    if (r.ok) onLoggedIn(r.data);
    else {
      setError(r.error);
      setUnavailable(!!r.unavailable);
    }
  };

  return (
    <div className="flex h-full items-center justify-center p-6">
      <form onSubmit={submit} className="w-full max-w-sm space-y-4 rounded-xl border bg-card p-7">
        <div>
          <img src={logoUrl} alt="WinSpot" width={131} height={24} className="mb-5 h-6 w-auto" />
          <h1 className="text-lg font-semibold">
            <TitleIcon name="login" />
            로그인
          </h1>
          <p className="mt-1 text-[13px] text-muted-foreground">WinSpot 웹과 같은 아이디·비밀번호를 사용합니다.</p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="ws-user">아이디</Label>
          <Input id="ws-user" value={username} onChange={(e) => setUsername(e.target.value)} autoFocus />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="ws-pass">비밀번호</Label>
          <Input id="ws-pass" type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        <details className="text-[13px]">
          <summary className="cursor-pointer text-muted-foreground">
            <TitleIcon name="server" />
            서버 주소
          </summary>
          <Input className="mt-1.5" value={serverUrl} onChange={(e) => setServerUrl(e.target.value)} />
        </details>
        {error && <p className="text-[13px] text-destructive">{error}</p>}
        <Button type="submit" className="w-full gap-1.5" disabled={busy}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogIn className="h-4 w-4" />}
          로그인
        </Button>
        {onPrintOnly && unavailable && (
          <div className="border-t pt-4">
            <p className="mb-2 text-[13px] text-muted-foreground">서버가 안 되는 동안에도 파일과 수동 입력으로 인쇄할 수 있습니다.</p>
            <Button type="button" variant="outline" className="w-full gap-1.5" onClick={onPrintOnly}>
              <Printer className="h-4 w-4" />
              로그인 없이 인쇄만 하기
            </Button>
          </div>
        )}
      </form>
    </div>
  );
}
