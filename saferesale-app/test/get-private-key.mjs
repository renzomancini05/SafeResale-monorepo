import { mnemonicToAccount } from 'viem/accounts';
import { toHex } from 'viem';

const acc = mnemonicToAccount('parola1 parola2 parola3 parola4 parola5 parola6 parola7 parola8 parola9 parola10 parola11 parola12');
console.log('address:', acc.address);
console.log('privateKey:', toHex(acc.getHdKey().privateKey));