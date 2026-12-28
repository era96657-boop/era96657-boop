// 開局名稱中譯：常見開局與術語翻成中文，較冷門的人名、地名保留英文
(() => {
  const names = `Sicilian Defense=西西里防禦|French Defense=法蘭西防禦|Caro-Kann Defense=卡羅-康防禦|Ruy Lopez=西班牙開局|Italian Game=義大利開局|Scotch Game=蘇格蘭開局|Four Knights Game=四馬開局|Three Knights Opening=三馬開局|Petrov's Defense=俄羅斯防禦|Philidor Defense=菲利多爾防禦|Vienna Game=維也納開局|King's Gambit Accepted=接受王翼棄兵|King's Gambit Declined=拒王翼棄兵|King's Gambit=王翼棄兵|Queen's Gambit Accepted=接受后翼棄兵|Queen's Gambit Declined=拒后翼棄兵|Queen's Gambit=后翼棄兵|King's Indian Defense=古印度防禦|King's Indian Attack=王翼印度攻擊|Queen's Indian Defense=新印度防禦|Nimzo-Indian Defense=尼姆佐印度防禦|Bogo-Indian Defense=博戈印度防禦|Old Indian Defense=老印度防禦|Indian Defense=印度防禦|Grünfeld Defense=格林菲爾德防禦|Benoni Defense=別諾尼防禦|Benko Gambit=本科棄兵|Dutch Defense=荷蘭防禦|Slav Defense=斯拉夫防禦|Semi-Slav Defense=半斯拉夫防禦|Catalan Opening=加泰隆尼亞開局|English Opening=英國式開局|Réti Opening=列蒂開局|London System=倫敦體系|Scandinavian Defense=斯堪地那維亞防禦|Alekhine Defense=阿廖欣防禦|Pirc Defense=皮爾茨防禦|Modern Defense=現代防禦|Bird Opening=伯德開局|Bishop's Opening=象開局|Center Game=中心開局|Danish Gambit=丹麥棄兵|Trompowsky Attack=特羅姆波夫斯基攻擊|Queen's Pawn Game=后兵開局|King's Pawn Game=王兵開局|Zukertort Opening=祖克托特開局|Polish Opening=波蘭開局|Nimzo-Larsen Attack=尼姆佐-拉爾森攻擊`.split('|').map(x => x.split('='));
  const terms = [['Gambit Accepted','接受棄兵'],['Gambit Declined','拒棄兵'],['Countergambit','反棄兵'],['Gambit','棄兵'],['Variation','變例'],['Defense','防禦'],['Attack','攻擊'],['System','體系'],['Opening','開局'],['Game','開局'],['Line','路線'],['Exchange','兌換'],['Advance','挺進'],['Classical','古典'],['Modern','現代'],['Accepted','接受'],['Declined','拒絕'],['Main','主要'],['Dragon','龍式'],['Closed','封閉'],['Open','開放'],['Najdorf','納道爾夫'],['Scheveningen','舍維寧根'],['Berlin','柏林'],['Winawer','維納韋爾'],['Tarrasch','塔拉什']];
  window.apexZh = text => {
    for (const [en, zh] of names) text = text.replace(en, zh);
    for (const [en, zh] of terms) text = text.replace(new RegExp(`\\b${en}\\b`, 'g'), zh);
    return text.replace(/: /g, '：').replace(/, /g, '、').replace(/([一-龥]) (?=[一-龥])/g, '$1');
  };
})();
