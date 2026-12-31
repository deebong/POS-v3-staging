// Accept digits while preserving normal editing, selection and paste.
export const digits=(value,max=15)=>String(value??"").replace(/[^0-9]/g,"").slice(0,max);
export function bindDigits(input,onChange,max=15){
  input.setAttribute("inputmode","numeric");
  input.addEventListener("beforeinput",event=>{
    if(event.inputType==="insertText" && event.data && /[^0-9]/.test(event.data))event.preventDefault();
  });
  input.addEventListener("input",()=>{
    const old=input.value, pos=input.selectionStart??old.length;
    const clean=digits(old,max);
    if(old!==clean){
      const next=digits(old.slice(0,pos),max).length;input.value=clean;
      try{input.setSelectionRange(next,next);}catch{}
    }
    onChange(clean);
  });
}
