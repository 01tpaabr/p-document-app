export interface Example {
  name: string;
  xml: string;
  formula: string;
}

export const LIBRARY = `<library>
  <fiction>
    <fantasy>
      <Hobbit props="book" data="price=12"/>
      <ind name="u1">
        <Silmarillion prob="0.5" props="book" data="price=15"/>
        <Earthsea prob="0.7" props="book" data="price=9"/>
      </ind>
    </fantasy>
    <ind name="u2">
      <scifi prob="0.6">
        <mux name="u3">
          <Dune prob="0.5" props="book" data="price=12"/>
          <Foundation prob="0.3" props="book" data="price=10"/>
          <Neuromancer prob="0.2" props="book" data="price=11"/>
        </mux>
      </scifi>
    </ind>
  </fiction>
  <classics>
    <epics>
      <mux name="u4">
        <Iliad prob="0.6" props="book" data="price=14"/>
        <Odyssey prob="0.4" props="book" data="price=14"/>
      </mux>
    </epics>
    <drama>
      <Hamlet props="book" data="price=8"/>
      <ind name="u5">
        <Macbeth prob="0.7" props="book" data="price=8"/>
        <Othello prob="0.4" props="book" data="price=7"/>
      </ind>
    </drama>
  </classics>
  <ind name="u6">
    <science prob="0.5">
      <Origin props="book" data="price=18"/>
      <mux name="u7">
        <Principia prob="0.3" props="book" data="price=30"/>
        <Opticks prob="0.3" props="book" data="price=22"/>
      </mux>
    </science>
  </ind>
</library>`;

export const CATALOGUE = `<lib>
  <ind name="v">
    <Hobbit prob="0.8" props="book" data="title=1">
      <price>
        <mux name="u">
          <p100 prob="0.6"/>
          <p80 prob="0.3"/>
        </mux>
      </price>
    </Hobbit>
    <Silm prob="0.5" props="book" data="title=2"/>
  </ind>
</lib>`;

export const TARGETS = `<r>
  <ind name="v">
    <a prob="0.8">
      <mux name="u1">
        <t1 prob="0.6"/>
        <t2 prob="0.3"/>
      </mux>
      <ind name="u2">
        <t3 prob="0.5"/>
      </ind>
    </a>
    <b prob="0.5">
      <mux name="u3">
        <t4 prob="0.4"/>
      </mux>
    </b>
    <t5 prob="0.5" props="p"/>
  </ind>
</r>`;

export const PAIRS = `<r>
  <ind name="v">
    <a prob="0.5" data="e=0">
      <a' data="e=2"/>
    </a>
    <b prob="0.5" data="e=1">
      <b' data="e=0"/>
    </b>
    <c prob="0.5" data="e=2">
      <c' data="e=1"/>
    </c>
  </ind>
  <mux name="w">
    <m1 prob="0.6" data="e=3">
      <m1' data="e=4"/>
    </m1>
    <m2 prob="0.3" data="e=4">
      <m2' data="e=0"/>
    </m2>
  </mux>
</r>`;

export const EXAMPLES: Example[] = [
  { name: 'Library', xml: LIBRARY, formula: '⟨↓↓↓[book]⟩_0.9' },
  { name: 'Book catalogue', xml: CATALOGUE, formula: '⟨↓[book]↓↓⟩_0.7' },
  { name: 'At least one target', xml: TARGETS, formula: '⟨↓↓ ∪ ↓[p]⟩_0.9' },
  { name: 'At least one pair', xml: PAIRS, formula: '⟨↓ =_e ↓↓⟩_0.5' },
];
