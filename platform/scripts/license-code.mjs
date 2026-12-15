import {createHmac} from 'node:crypto';
const slug=process.argv[2],key=process.env.LICENSE_SIGNING_KEY;
if(!/^[a-z][a-z0-9-]{1,38}[a-z0-9]$/.test(slug||'')||!key||key.length<32){console.error('Firma kodu ve sunucuyla aynı en az 32 karakterli LICENSE_SIGNING_KEY ortam sırrı gerekli.');process.exit(1)}
console.log(createHmac('sha256',key).update('trocki-su-license-v1:'+slug).digest('hex').match(/.{8}/g).join('-'));
