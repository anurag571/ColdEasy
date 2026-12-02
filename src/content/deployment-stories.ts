export interface DeploymentStoryStat {
  label: string;
  before: string;
  after: string;
  afterLabel: string;
}

export interface DeploymentStoryProfile {
  id: 'gunja-devi' | 'shobha-devi';
  name: string;
  location: string;
  image?: string;
  imageAlt: string;
  caption: string;
  width: number;
  height: number;
  sections: { heading: string; paragraphs: string[] }[];
  stat: DeploymentStoryStat;
}

export interface DeploymentStory {
  slug: string;
  title: string;
  stateId: 'bihar';
  places: string[];
  partners: { name: string; role: string }[];
  programme: string;
  deployedOn: string;
  heroImage: string;
  heroImageAlt: string;
  heroWidth: number;
  heroHeight: number;
  background: string[];
  challengesIntro: string;
  challenges: string[];
  intervention: { heading: string; intro: string; trainingHeading: string; training: string };
  impactIntro: string;
  impact: { title: string; body: string; icon: string }[];
  whatChanged: { tagline: string; points: string[] };
  profiles: DeploymentStoryProfile[];
  pullQuote?: { text: string; attribution: string; status: 'paraphrase-pending' | 'verbatim-consented' };
  sourceUrl: string;
  consent: { photos: 'pending' | 'real-consented'; personalDetails: 'pending' | 'consented' };
}

const rupee = (text: string) =>
  text.replaceAll('Rs. ', '₹').replaceAll('INR ', '₹').replaceAll('~INR ', '~₹');

export const DEPLOYMENT_STORIES: DeploymentStory[] = [
  {
    slug: 'improving-livelihood-resilience',
    title: 'Improving Livelihood Resilience Through ColdEasy Box Support',
    stateId: 'bihar',
    places: ['Patna', 'Gaya'],
    partners: [
      { name: 'Mahila Housing Trust (MHT)', role: 'Implementing partner' },
      { name: 'JEEViKA, Government of Bihar', role: 'SJY Urban Programme' },
    ],
    programme: 'Satat Jeevikoparjan Yojana (SJY) Urban Programme, JEEViKA',
    deployedOn: '2026-04',
    heroImage: '/stories/shobha-devi.webp',
    heroImageAlt: 'Shobha Devi at her vegetable shop in Gaya',
    heroWidth: 1000,
    heroHeight: 1102,
    background: [
      'Mahila Housing Trust (MHT), in collaboration with Temperate Tech, provides technical assistance to strengthen climate-resilient livelihoods for urban poor families across Bihar. Under the Satat Jeevikoparjan Yojana (SJY) Urban Programme run by JEEViKA, women like Gunja Devi and Shobha Devi received financial and asset support to start small vegetable vending businesses.',
      'But extreme summer heat and the lack of proper storage kept eating into their daily earnings through spoilage. MHT identified both women as beneficiaries for the "ColdEasy Box" intervention, providing the storage unit along with training on its use, maintenance, and safe vegetable storage practices.',
    ],
    challengesIntro:
      "Both Gunja Devi in Patna and Shobha Devi in Gaya ran small vegetable-vending businesses with support from JEEViKA's SJY programme, but without proper storage, extreme summer heat left them losing produce — and income — every single day.",
    challenges: [
      'Extreme summer heat and changing climatic conditions',
      'No proper storage facilities for vegetables and fruits',
      rupee('Rs. 100–200 lost daily to spoiled produce'),
      'Limited business capital and small daily stock',
      'Forced distress selling at lower prices',
    ],
    intervention: {
      heading: 'The ColdEasy Box',
      intro: 'Mahila Housing Trust (MHT), in collaboration with Temperate Tech, has been providing technical assistance to strengthen climate-resilient livelihoods for urban poor families. Under this initiative, both Gunja Devi and Shobha Devi were identified as beneficiaries for the ColdEasy Box intervention.',
      trainingHeading: 'Technical Training on Safe Storage',
      training:
        'MHT provided both women with technical training on the use, maintenance, and benefits of the ColdEasy Box for safe storage of vegetables and fruits during extreme heat conditions. The storage box helped maintain freshness of perishable items and reduced the impact of heat-related spoilage — with Shobha Devi receiving her unit in April 2026.',
    },
    impactIntro:
      'More than a month after receiving the ColdEasy Box, both Gunja Devi and Shobha Devi report visible improvements in livelihood and income stability.',
    impact: [
      {
        icon: 'TrendingDown',
        title: 'Spoilage Significantly Reduced',
        body: 'Both women report spoilage of vegetables and fruits has significantly reduced, and daily income losses during heatwaves have stopped entirely.',
      },
      {
        icon: 'IndianRupee',
        title: "Gunja Devi's Income Increased",
        body: rupee(
          'Her daily earnings rose from Rs. 800–1,200 to approximately Rs. 1,200–1,500 per day during the summer season.',
        ),
      },
      {
        icon: 'PiggyBank',
        title: rupee('Shobha Devi Saves ~INR 1,500/Month'),
        body: rupee(
          'Since receiving the ColdEasy Box in April 2026, her losses reduced substantially, resulting in estimated monthly savings of nearly INR 1,500.',
        ),
      },
      {
        icon: 'PackagePlus',
        title: 'Improved Purchasing Capacity',
        body: 'Both vendors can now safely store extra produce overnight and buy larger quantities without fear of spoilage, strengthening business stability.',
      },
    ],
    whatChanged: {
      tagline: 'Safer Storage. Fewer Losses. Steadier Income.',
      points: [
        'Stops daily income losses from heat spoilage',
        'Increases purchasing capacity and daily stock',
        'Strengthens financial stability and business sustainability',
      ],
    },
    profiles: [
      {
        id: 'gunja-devi',
        name: 'Gunja Devi',
        location: 'Kumhrar, Patna, Bihar',
        image: '/stories/gunja-devi.webp',
        imageAlt: 'Gunja Devi with her vegetable cart in Patna',
        caption: 'Gunja Devi with her vegetable cart in Patna',
        width: 1000,
        height: 1000,
        sections: [
          {
            heading: 'Background',
            paragraphs: [
              'Gunja Devi lives in Kumhrar, Patna, with her husband and five children, having resided in the slum community for the past 15 years after her marriage. Her eldest daughter is 14 years old and her youngest child is 5; all her children study in a government school.',
              'Earlier, Gunja Devi worked as a household helper while her husband earned a daily wage as a labourer. Despite working hard, the family struggled to manage daily expenses and ensure stable income for their children’s education and wellbeing.',
              rupee(
                'In 2024, Gunja Devi was selected under the Satat Jeevikoparjan Yojana (SJY) Urban Programme implemented by JEEViKA. Under the programme, she received financial support of Rs. 15,000 to start a vegetable vending business, along with livelihood asset support worth approximately Rs. 40,000, including a vegetable cart and vegetables to initiate her business.',
              ),
            ],
          },
          {
            heading: 'Before the Intervention',
            paragraphs: [
              'Although JEEViKA supported Gunja Devi in starting her vegetable vending business, she continued to face significant challenges during extreme summer heat and changing climatic conditions. The absence of proper storage facilities exposed vegetables and fruits to heat, leading to frequent spoilage.',
              rupee(
                'During peak summer days, she incurred income losses of around Rs. 100–200 per day due to damaged and spoiled produce. Since she could not safely store unsold vegetables and fruits, she was forced to either sell them at lower prices or dispose of them, directly affecting her daily earnings and purchasing capacity. Before the intervention, her daily income ranged between Rs. 800–1,200, depending on weather conditions and spoilage losses.',
              ),
            ],
          },
          {
            heading: 'Intervention by Mahila Housing Trust (MHT) with the Support of Temperate Tech',
            paragraphs: [
              'Mahila Housing Trust (MHT), in collaboration with Temperate Tech, has been providing technical assistance to strengthen climate-resilient livelihoods for urban poor families. Under this initiative, Gunja Devi was identified as a beneficiary for the "ColdEasy Box" intervention.',
              'MHT provided her with technical training on the use, maintenance, and benefits of the ColdEasy Box for safe storage of vegetables and fruits during extreme heat conditions. The storage box helped maintain freshness of perishable items and reduced the impact of heat-related spoilage.',
            ],
          },
          {
            heading: 'After the Intervention',
            paragraphs: [
              'Gunja Devi has been using the ColdEasy Box for more than one month. The intervention has brought visible improvements in her livelihood and income stability: spoilage of vegetables and fruits has significantly reduced, daily income losses during heatwaves have stopped, she is now able to safely store extra vegetables and fruits for sale the following day, and her purchasing capacity has improved as she can buy larger quantities without fear of spoilage.',
              rupee(
                'As a result, her daily earnings have increased from Rs. 800–1,200 earlier to approximately Rs. 1,200–1,500 per day during the summer season. The ColdEasy Box has directly contributed to strengthening her climate resilience and improving the sustainability of her livelihood.',
              ),
            ],
          },
        ],
        stat: {
          label: 'Before',
          before: rupee('Rs. 800–1,200 / day'),
          after: rupee('Rs. 1,200–1,500 / day'),
          afterLabel: 'Income during summer months',
        },
      },
      {
        id: 'shobha-devi',
        name: 'Shobha Devi',
        location: 'Gaya, Bihar',
        image: '/stories/shobha-devi.webp',
        imageAlt: 'Shobha Devi at her vegetable shop in Gaya',
        caption: 'Shobha Devi at her vegetable shop in Gaya',
        width: 1000,
        height: 1102,
        sections: [
          {
            heading: 'Background',
            paragraphs: [
              rupee(
                'Shobha Devi lives in Gaya, one of the hottest regions in Bihar. She is a widow and lives with her three children in her in-laws’ house; all her children study in a government school. To support her family, Shobha Devi has been running a small vegetable-selling business for more than four years, independently managing the purchase, transportation, and sale of vegetables from a small rented shop at the corner of the local market, for which she pays a monthly rent of INR 2,000.',
              ),
              'Before joining the JEEViKA Satat Jeevikoparjan Yojana (SJY) programme, her business was very small and limited in stock. Due to financial constraints, she could only purchase a small quantity of vegetables each day, which limited her income and customer reach.',
              rupee(
                'Under the SJY programme, Shobha Devi was selected for support under the micro-enterprise initiative for vegetable vending. She received INR 15,000 as the first tranche of financial support and an additional asset transfer worth INR 30,000 in the form of vegetables to strengthen her business.',
              ),
            ],
          },
          {
            heading: 'Facing a Climate Gap in the Support',
            paragraphs: [
              'Although the support helped her expand the scale of her enterprise, climate change-related risks and safety measures were not initially included as part of the asset support. Rising temperatures and extreme heat conditions in Gaya significantly affected her livelihood — due to the lack of proper storage facilities and heat protection arrangements, vegetables spoiled quickly, especially during summer months.',
            ],
          },
          {
            heading: 'Intervention by Mahila Housing Trust (MHT) with the Support of Temperate Tech',
            paragraphs: [
              'Recognizing these challenges, Mahila Housing Trust intervened to strengthen climate resilience within Shobha Devi’s livelihood activity. With the support of Temperate Tech, a "ColdEasy Box" was provided to her along with proper training on its usage, maintenance, and vegetable storage practices. She received the ColdEasy Box in April 2026.',
            ],
          },
          {
            heading: 'After the Intervention',
            paragraphs: [
              rupee(
                'Since receiving the storage unit, Shobha Devi has experienced a significant reduction in vegetable spoilage caused by extreme heat conditions. Earlier, she used to face daily losses of INR 100–200 due to spoilage of perishable vegetables. After using the ColdEasy Box, her losses reduced substantially, resulting in estimated savings of nearly INR 1,500 per month.',
              ),
              'The intervention has enabled her to preserve vegetables for a longer duration, maintain better quality produce, and increase her inventory without fear of heavy spoilage losses. Through climate adaptation support and awareness, Shobha Devi also received guidance on heat-risk management, improved vegetable handling practices, and low-cost climate-resilient measures to protect her livelihood from extreme weather conditions.',
              'The reduction in losses and improvement in storage capacity have strengthened her financial stability, increased her savings, and improved the sustainability of her vegetable business — enabling her to continue supporting her children’s education and household expenses more effectively.',
            ],
          },
        ],
        stat: {
          label: 'Before',
          before: rupee('INR 100–200 / day in losses'),
          after: rupee('~INR 1,500 / month saved'),
          afterLabel: 'Since receiving the ColdEasy Box',
        },
      },
    ],
    pullQuote: {
      text: 'Earlier I lost around ₹100–200 daily. With ColdEasy Box my daily income losses have stopped. I am now able to safely store extra vegetables and fruits for sale on the following day.',
      attribution: 'Gunja Devi, Vegetable Vendor',
      status: 'paraphrase-pending',
    },
    sourceUrl: 'https://www.coldeasy.in/deployment-story/improving-livelihood-resilience',
    consent: { photos: 'pending', personalDetails: 'pending' },
  },
];

export function deploymentStoryBySlug(slug: string) {
  return DEPLOYMENT_STORIES.find((story) => story.slug === slug);
}
