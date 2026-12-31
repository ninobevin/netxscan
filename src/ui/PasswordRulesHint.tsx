import { useEffect, useState } from 'react';
import { passwordRulesText } from '../shared/security-types';

/** The password rules that apply now, shown where a new password is typed. */
export function PasswordRulesHint() {
  const [text, setText] = useState('');

  useEffect(() => {
    void window.netxscan.getSecuritySettings().then((result) => {
      if (result.ok) {
        setText(passwordRulesText(result.settings));
      }
    });
  }, []);

  return <p className="text-xs text-muted-foreground">{text}</p>;
}
