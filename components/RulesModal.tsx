'use client';

import React from 'react';
import { motion } from 'motion/react';
import { X } from 'lucide-react';

interface RulesModalProps {
  activeGameTab?: 'gomoku' | 'domino' | 'basket' | 'penalty';
  onClose: () => void;
}

export default function RulesModal({
  activeGameTab = 'gomoku',
  onClose,
}: RulesModalProps) {
  const isDomino = activeGameTab === 'domino';
  const isBasket = activeGameTab === 'basket';
  const isPenalty = activeGameTab === 'penalty';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="rules-modal-title"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, y: 24, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-lg max-h-[88vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-[#141418] border border-white/10 shadow-2xl overflow-hidden"
      >
        <div className="flex items-start justify-between gap-4 p-5 sm:p-6 pb-4 border-b border-white/[0.08]">
          <div>
            <p
              className={`text-xs font-medium mb-1 ${
                isPenalty
                  ? 'text-cyan-400'
                  : isBasket
                  ? 'text-orange-400'
                  : isDomino
                  ? 'text-emerald-400'
                  : 'text-[#e50914]'
              }`}
            >
              {isPenalty
                ? 'Pènalte 1v1 · 5 tir chak'
                : isBasket
                ? 'Basket 1v1 · 90 segonn'
                : isDomino
                ? 'Domino 1v1 · Best of 3'
                : 'Gomoku 50×50'}
            </p>
            <h2 id="rules-modal-title" className="font-display text-2xl font-bold text-white">
              Règ Jwèt la
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fèmen"
            className="flex h-10 w-10 items-center justify-center rounded-lg text-[#a1a1aa] hover:text-white hover:bg-white/10 transition"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5 text-sm text-[#d4d4d8] leading-relaxed">
          {isPenalty ? (
            <>
              <div className="space-y-2">
                <h3 className="text-base font-bold text-white">1. Fòma match la</h3>
                <p>
                  Chak jwè tire <strong className="text-white">5 pènalte</strong>. Ou kòmanse
                  kòm <strong className="text-cyan-400">tirè</strong> pou 5 premye tir yo, apre sa
                  wòl yo ranvèse: ou vin <strong className="text-cyan-300">gadyen</strong> pou blòke
                  5 tir Bot la.
                </p>
              </div>

              <div className="space-y-2">
                <h3 className="text-base font-bold text-white">2. Sudden Death</h3>
                <p>
                  Si skò a rete egal apre 5–5 (oswa egalite apre chak tou siplemantè), match la
                  pase nan <strong className="text-cyan-300">Sudden Death</strong>: 1 tir chak pa
                  tou jiskaske gen yon gayan.
                </p>
              </div>

              <div className="space-y-2">
                <h3 className="text-base font-bold text-white">3. Kòman pou tire &amp; blòke</h3>
                <ul className="list-disc pl-5 space-y-1.5">
                  <li>
                    <strong className="text-white">Tirè:</strong> Klike (oswa peze) dirèkteman sou 1
                    nan 6 bouton zòn anba gòl la (<strong className="text-cyan-300">Gòch Wo</strong>,{' '}
                    <strong className="text-cyan-300">Sant Wo</strong>,{' '}
                    <strong className="text-cyan-300">Dwat Wo</strong>,{' '}
                    <strong className="text-cyan-300">Gòch Ba</strong>,{' '}
                    <strong className="text-cyan-300">Sant Ba</strong>,{' '}
                    <strong className="text-cyan-300">Dwat Ba</strong>) pou tire touswit nan 1 sèl
                    klike.
                  </li>
                  <li>
                    <strong className="text-white">Gadyen:</strong> Chwazi ki kote ou vle plonje
                    anvan revèy la fini pou blòke tir Bot la.
                  </li>
                </ul>
              </div>

              <div className="space-y-2 pt-3 border-t border-white/[0.08]">
                <h3 className="text-base font-bold text-white">4. Mòd Gratis &amp; Mòd Pari «Lejand»</h3>
                <ul className="list-disc pl-5 space-y-1.5">
                  <li>
                    <strong className="text-white">Mòd Gratis kont Bot:</strong> Lanse dirèkteman sou
                    nivo <strong className="text-white">Mwayen</strong> san okenn miz HTG.
                  </li>
                  <li>
                    <strong className="text-cyan-400">Mòd Pari kont Bot Lejand:</strong> Miz minimòm
                    se <strong className="text-white">250 HTG</strong>. Bot Lejand la li abitid tir ou
                    epi li pi rapid. Si ou genyen, ou touche{' '}
                    <strong className="text-cyan-300">2× miz ou</strong> (0% frè).
                  </li>
                  <li>
                    <strong className="text-white">Abandòn otomatik:</strong> Si ou kite paj la,
                    chanje onglet, oswa klike Kite pandan yon match Pari, li pèdi otomatikman san
                    ranbousman.
                  </li>
                </ul>
              </div>
            </>
          ) : isBasket ? (
            <>
              <div className="space-y-2">
                <h3 className="text-base font-bold text-white">1. Objektif jwèt la</h3>
                <p>
                  Match la dire <strong className="text-white">90 segonn</strong>{' '}
                  (revèy desann <span className="font-mono text-amber-400">1:30 → 0:00</span>).
                  Moun ki fè plis pwen an genyen match la.
                </p>
              </div>

              <div className="space-y-2">
                <h3 className="text-base font-bold text-white">2. Kòman pwen yo konte</h3>
                <ul className="list-disc pl-5 space-y-1.5">
                  <li>
                    <strong className="text-white">2 pwen:</strong> Panyen nòmal tou pre panyen an.
                  </li>
                  <li>
                    <strong className="text-amber-400">3 pwen:</strong> Lè ou tire dèyè liy{' '}
                    <span className="font-mono text-amber-400">3 PTS</span> lan.
                  </li>
                  <li>
                    <strong className="text-white">Sudden Death:</strong> Si skor la egal a{' '}
                    <span className="font-mono">0:00</span>, gen yon pwolongasyon{' '}
                    <strong className="text-white">30s</strong> kote pwochen panyen an genyen
                    imedyatman.
                  </li>
                </ul>
              </div>

              <div className="space-y-2">
                <h3 className="text-base font-bold text-white">3. Kontwòl yo</h3>
                <ul className="list-disc pl-5 space-y-1.5">
                  <li>
                    Bouton <strong className="text-white">Gòch / Dwat</strong> a gòch pou deplase
                    sou teren an.
                  </li>
                  <li>
                    Bouton <strong className="text-white">Sote</strong> a dwat pou sote, blòke oswa
                    pran rebon.
                  </li>
                  <li>
                    Bouton <strong className="text-orange-400">Tire / Vòlè</strong>: kenbe li pou
                    chaje fòs tir la sou mèt la, epi lage nan <strong className="text-emerald-400">zòn vèt la</strong>{' '}
                    (distans, wotè sote ak liy 3 pts chanje presizyon an). Si Bot la gen boul la,
                    peze l pou eseye vòlè l.
                  </li>
                </ul>
              </div>

              <div className="space-y-2 pt-3 border-t border-white/[0.08]">
                <h3 className="text-base font-bold text-white">4. Mòd Gratis &amp; Mòd Pari «Lejand»</h3>
                <ul className="list-disc pl-5 space-y-1.5">
                  <li>
                    <strong className="text-white">Mòd Gratis kont Bot:</strong> Lanse dirèkteman sou
                    nivo <strong className="text-white">Mwayen</strong> san okenn miz HTG.
                  </li>
                  <li>
                    <strong className="text-amber-400">Mòd Pari kont Bot Lejand:</strong> Miz minimòm
                    se <strong className="text-white">250 HTG</strong>. Si ou genyen, ou touche
                    egzakteman <strong className="text-emerald-400">2× miz ou</strong> (0% frè).
                  </li>
                  <li>
                    <strong className="text-white">Abandòn otomatik:</strong> Si ou kite paj la,
                    fèmen onglet la, oswa klike Kite pandan yon match Pari, li pèdi otomatikman epi
                    miz la pa retounen.
                  </li>
                  <li>
                    <strong className="text-orange-400">Anliy (Pati Prive &amp; Defi Piblik):</strong>{' '}
                    Miz HTG yo blòke sou sèvè a anvan match la kòmanse; ganyan an pran{' '}
                    <strong className="text-emerald-400">90% pòt la</strong>, egalite ranbouse, epi
                    abandòn bay advèsè a viktwa a.
                  </li>
                </ul>
              </div>
            </>
          ) : isDomino ? (
            <>
              <div className="space-y-2">
                <h3 className="text-base font-bold text-white">1. Objektif jwèt la</h3>
                <p>
                  Premye jwè ki rive genyen <strong className="text-white">2 manch</strong>{' '}
                  (fòma <em>Best of 3</em>) genyen match la. Si skor la rive 1-1, gen yon
                  3èm manch desizif.
                </p>
              </div>

              <div className="space-y-2">
                <h3 className="text-base font-bold text-white">2. Kòman pati a mache</h3>
                <p>
                  Chak jwè kòmanse ak <strong className="text-white">7 zo</strong>. Ou mete
                  yon zo ki gen menm chif ak youn nan de (2) pwent chèn lan.
                </p>
              </div>

              <div className="space-y-2">
                <h3 className="text-base font-bold text-white">3. Varyant yo</h3>
                <ul className="list-disc pl-5 space-y-1.5">
                  <li>
                    <strong className="text-white">Domino Bloke:</strong> Si ou pa ka jwe,
                    ou pase tou w. Lè okenn jwè pa ka jwe, moun ki gen mwens pwen nan men
                    l lan genyen manch lan.
                  </li>
                  <li>
                    <strong className="text-white">Domino Tire nan Pil:</strong> Si ou pa
                    ka jwe, ou tire zo nan pil la jiskaske ou jwenn youn pou jwe (oswa pil
                    la fini).
                  </li>
                </ul>
              </div>

              <div className="space-y-2 pt-3 border-t border-white/[0.08]">
                <h3 className="text-base font-bold text-white">4. Egalite &amp; Abandòn</h3>
                <p>
                  Si yon manch fini an egalite pwen, manch lan ranbouse/rejwe. Si yon jwè
                  kite pati a oswa tan l fini, lòt la genyen otomatikman.
                </p>
              </div>
            </>
          ) : (
            <>
              <div className="space-y-2">
                <h3 className="text-base font-bold text-white">1. Objektif jwèt la</h3>
                <p>
                  Premye jwè ki rive mete <strong className="text-white">5 pyès youn apre lòt</strong>{' '}
                  an liy dwat — swa orizontal, vètikal, oswa dyagonal — genyen pati a.
                </p>
              </div>

              <div className="space-y-2">
                <h3 className="text-base font-bold text-white">2. Kòman tou yo mache</h3>
                <ul className="list-disc pl-5 space-y-1.5">
                  <li>
                    De jwè yo jwe ak koulè <strong className="text-white">Nwa</strong> ak{' '}
                    <strong className="text-[#e50914]">Wouj</strong>.
                  </li>
                  <li>
                    <strong className="text-white">Nwa toujou kòmanse an premye.</strong>
                  </li>
                  <li>
                    Chak jwè mete yon sèl pyès pa tou nan nenpòt kare vid sou griy kaye 50×50 lan.
                  </li>
                  <li>
                    Yon fwa ou depoze yon pyès sou griy la, ou pa ka deplase li ni retire li (sòf si
                    ou itilize bouton <strong className="text-white">Anile</strong> nan Mòd Gratis).
                  </li>
                </ul>
              </div>

              <div className="space-y-2">
                <h3 className="text-base font-bold text-white">3. Egalite (Match Nil)</h3>
                <p>
                  Si tout 2,500 kare sou griy 50×50 lan vin plen san okenn jwè pa rive aliyen 5 pyès,
                  pati a fini an <strong className="text-white">Egalite</strong>. Nan mòd pari, miz la
                  tounen nan balans ou.
                </p>
              </div>

              <div className="space-y-2 pt-3 border-t border-white/[0.08]">
                <h3 className="text-base font-bold text-white">4. Règ Mòd Pari (HTG)</h3>
                <ul className="list-disc pl-5 space-y-1.5">
                  <li>
                    Miz minimòm nan se <strong className="text-white">250 HTG</strong>. Ou pa ka mize
                    plis pase balans ou.
                  </li>
                  <li>
                    <strong className="text-white">Pari Enliy:</strong> Pòt total la se miz 2 jwè yo
                    ansanm. <strong className="text-white">Tizè pran 10%</strong> epi ganyan an pran{' '}
                    <strong className="text-emerald-400">90%</strong> (egzanp: 2 × 250 HTG = 500 HTG →
                    frè 50 HTG, ganyan an resevwa 450 HTG).
                  </li>
                  <li>
                    Bouton <strong className="text-white">Anile</strong> dezaktive nan tout pati pari.
                  </li>
                </ul>
              </div>

              <div className="space-y-2 pt-3 border-t border-white/[0.08]">
                <h3 className="text-base font-bold text-white">5. Navigasyon sou griy 50×50</h3>
                <p>
                  Glise dwèt ou (oswa trennen sourit la) pou deplase sou kaye a. Sèvi ak de dwèt
                  oswa bouton <strong className="text-white">+ / −</strong> pou rale oswa pouse griy
                  la, epi <strong className="text-white">Rèze</strong> pou retounen nan sant la.
                </p>
              </div>
            </>
          )}
        </div>

        <div className="p-5 border-t border-white/[0.08]">
          <button
            type="button"
            onClick={onClose}
            className={`w-full h-12 rounded-xl text-sm font-bold transition ${
              isBasket
                ? 'bg-orange-500 hover:bg-orange-400 text-[#0b0b0d]'
                : isDomino
                ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                : 'bg-[#e50914] hover:bg-[#cc0812] text-white'
            }`}
          >
            Mwen Konprann
          </button>
        </div>
      </motion.div>
    </div>
  );
}
