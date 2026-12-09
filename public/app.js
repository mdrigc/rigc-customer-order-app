const $=s=>document.querySelector(s);$("#year").textContent=new Date().getFullYear();
$("#orderForm").onsubmit=async e=>{
  e.preventDefault();
  const form=e.currentTarget;
  let b=form.querySelector("button");
  b.disabled=true;
  $("#msg").textContent="Submitting…";
  try{
    let r=await fetch("/api/orders",{
      method:"POST",
      headers:{"Content-Type":"application/json"},
      body:JSON.stringify(Object.fromEntries(new FormData(form)))
    });
    let d=await r.json();
    if(!r.ok)throw Error(d.error);
    $("#msg").className="success";
    $("#msg").textContent=`Order accepted. Reference: ${d.orderId}. Save it and contact RIGC to confirm quotation.`;
    form.reset();
  }catch(x){
    $("#msg").className="error";
    $("#msg").textContent=x.message;
  }finally{
    b.disabled=false;
  }
};
$("#adminOpen").onclick=()=>{$("#modal").classList.add("show");$("#loginpanel").hidden=false;$("#dashboard").hidden=true;$("#adminmsg").textContent=""};$("#close").onclick=()=>$("#modal").classList.remove("show");$("#modal").onclick=e=>{if(e.target===$("#modal"))$("#modal").classList.remove("show")};
async function api(url,opt={}){let r=await fetch(url,{...opt,headers:{"Content-Type":"application/json",...(opt.headers||{})}}),d=await r.json();if(!r.ok)throw Error(d.error||"Request failed");return d}
$("#login").onclick=async()=>{try{await api("/api/admin/login",{method:"POST",body:JSON.stringify({username:$("#user").value,password:$("#pass").value})});$("#loginpanel").hidden=true;$("#dashboard").hidden=false;await load()}catch(e){$("#adminmsg").className="error";$("#adminmsg").textContent=e.message}};
$("#logout").onclick=async()=>{await api("/api/admin/logout",{method:"POST",body:"{}"});$("#dashboard").hidden=true;$("#loginpanel").hidden=false};
function esc(s){return String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
async function load(){let d=await api("/api/admin/orders");$("#stats").innerHTML=[["All orders",d.length],["Payment pending",d.filter(o=>o.paymentStatus==="Pending").length],["In progress",d.filter(o=>o.orderStatus==="In Progress").length],["Completed",d.filter(o=>o.orderStatus==="Completed").length]].map(x=>`<span><b>${x[1]}</b>${x[0]}</span>`).join("");$("#rows").innerHTML=d.map(o=>`<tr><td><b>${esc(o.id)}</b><br>${esc(o.customerName)}<br>${esc(o.email)}<br>${esc(o.whatsapp)}</td><td><b>${esc(o.service)}</b><div class="desc">${esc(o.description)}</div>${esc(o.budget)}</td><td>${new Date(o.createdAt).toLocaleDateString()}</td><td><input data-amount="${esc(o.id)}" value="${esc(o.amount)}" placeholder="Quote"></td><td><select data-pay="${esc(o.id)}">${["Pending","Paid","Rejected"].map(s=>`<option ${s===o.paymentStatus?"selected":""}>${s}</option>`).join("")}</select></td><td><select data-status="${esc(o.id)}">${["Received","In Progress","Completed","Cancelled"].map(s=>`<option ${s===o.orderStatus?"selected":""}>${s}</option>`).join("")}</select></td><td><button class="savebtn" data-save="${esc(o.id)}">Save</button></td></tr>`).join("")||"<tr><td colspan='7'>No orders yet.</td></tr>";document.querySelectorAll("[data-save]").forEach(btn=>btn.onclick=async()=>{let id=btn.dataset.save;try{await api("/api/admin/orders/"+encodeURIComponent(id),{method:"PATCH",body:JSON.stringify({amount:$(`[data-amount="${id}"]`).value,paymentStatus:$(`[data-pay="${id}"]`).value,orderStatus:$(`[data-status="${id}"]`).value})});btn.textContent="Saved";await load()}catch(e){alert(e.message)}})}
