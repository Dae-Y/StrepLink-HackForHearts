# StrepLink workflows

## 1. Strep A testing

```mermaid
flowchart TD
    A("Clinic assessment") --> B("Swab collection")
    B --> C("Laboratory culture")
    B --> D("Point-of-care testing")
    C --> E("Verify results")
    D --> E
    E --> G("Review follow-up")
    A --> F("Treatment record")
    F --> G
    G --> H("Report and hand over")
    classDef base fill:#F3F4F6,stroke:#CBD1D8,color:#253443
    classDef check fill:#FFE2AF,stroke:#BE780C,color:#372813
    classDef focus fill:#FFD1CF,stroke:#D34A42,color:#481E21
    classDef report fill:#CDE8FF,stroke:#1671BD,color:#163652
    class A,B,C,D base
    class E,F check
    class G focus
    class H report
```

The treatment record gives a date only. When treatment and the result fall on the same day, the records cannot establish which came first.

## 2. Follow-up records

```mermaid
flowchart TD
    A("11,509 tested visits") --> B("7,624 not referred")
    A --> C("3,885 referred")
    C --> D("2,699 complete")
    C --> E("1,186 incomplete")
    classDef base fill:#F3F4F6,stroke:#CBD1D8,color:#253443
    class A,B base
    style C fill:#CDE8FF,stroke:#1671BD,color:#163652
    style D fill:#CCEFDF,stroke:#27825E,color:#153E31
    style E fill:#FFD1CF,stroke:#D34A42,color:#481E21
```

No follow-up due dates are supplied. An incomplete record does not establish a missed visit.

## 3. Clinic handover

```mermaid
flowchart TD
    A("Select area, dates and test method") --> B("Review evidence")
    B --> C("Select reviewer role")
    C --> D("Draft handover")
    D --> E{"Approved?"}
    E -->|Edit| D
    E -->|Yes| F("Copy summary")
    style A fill:#F3F4F6,stroke:#CBD1D8,color:#253443
    style B fill:#FFE2AF,stroke:#BE780C,color:#372813
    style C fill:#F3F4F6,stroke:#CBD1D8,color:#253443
    style D fill:#CDE8FF,stroke:#1671BD,color:#163652
    style E fill:#FFE2AF,stroke:#BE780C,color:#372813
    style F fill:#CCEFDF,stroke:#27825E,color:#153E31
```

Approval covers the summary only. The browser saves the [approval history](METHODS.md#follow-up-and-approval) locally. No message is sent.

[Hack for Hearts synthetic dataset](https://github.com/perth-ai/hack-for-hearts-data/tree/feca8341b3eba4e78e3a8a1fa1145865315ea67a) · Interfuze · [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/) · Counts grouped by tested visit.
