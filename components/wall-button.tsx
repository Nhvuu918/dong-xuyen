'use client';
import {useFormStatus} from 'react-dom';
export default function WallButton({label,value,selected}:{label:string;value?:string;selected?:boolean}) {
  const {pending}=useFormStatus();
  return <button type="submit" disabled={pending} aria-pressed={selected} name={value?'value':undefined} value={value}>{label}</button>;
}
