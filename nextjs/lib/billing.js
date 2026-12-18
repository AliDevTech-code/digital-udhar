// Legacy response shape kept so previously installed app versions can refresh
// without changing their saved ledger data. Payments and admin access are gone.
export async function billingStatus(){return {mode:'disabled',admin:false,writeAllowed:true};}
