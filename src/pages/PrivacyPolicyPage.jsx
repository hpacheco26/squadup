import React from 'react';
import { useNavigate } from 'react-router-dom';
import { IoIosArrowBack } from 'react-icons/io';
import useLanguageStore from '../store/languageStore';

function PrivacyPolicyPage() {
    const navigate = useNavigate();
    const { t } = useLanguageStore();

    return (
        <div style={{ display: 'flex', flexDirection: 'column', height: '100vh' }}>
            <header style={{
                display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                padding: '12px 16px', backgroundColor: 'var(--c-surface)', borderBottom: '1px solid var(--c-border)',
            }}>
                <button onClick={() => navigate(-1)} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '5px', display: 'flex', alignItems: 'center', color: 'var(--c-text-secondary)' }}>
                    <IoIosArrowBack size={24} />
                </button>
                <h1 style={{ fontSize: '1.15rem', fontWeight: '700', color: 'var(--c-text)', margin: 0 }}>
                    {t('privacyPolicy')}
                </h1>
                <div style={{ width: '34px' }} />
            </header>

            <div style={{ flex: 1, overflowY: 'auto', padding: '20px', lineHeight: '1.7', color: 'var(--c-text)', fontSize: '0.92rem' }}>
                <p style={{ color: 'var(--c-text-muted)', fontSize: '0.8rem', marginBottom: '16px' }}>
                    {t('lastUpdated')}: April 2026
                </p>

                <Section title={t('ppWhatWeCollectTitle')}>
                    {t('ppWhatWeCollectBody')}
                </Section>

                <Section title={t('ppHowWeUseTitle')}>
                    {t('ppHowWeUseBody')}
                </Section>

                <Section title={t('ppDataStorageTitle')}>
                    {t('ppDataStorageBody')}
                </Section>

                <Section title={t('ppThirdPartyTitle')}>
                    {t('ppThirdPartyBody')}
                </Section>

                <Section title={t('ppYourRightsTitle')}>
                    {t('ppYourRightsBody')}
                </Section>

                <Section title={t('ppContactTitle')}>
                    {t('ppContactBody')}
                </Section>
            </div>
        </div>
    );
}

function Section({ title, children }) {
    return (
        <div style={{ marginBottom: '20px' }}>
            <h2 style={{ fontSize: '1rem', fontWeight: '700', color: 'var(--c-text)', marginBottom: '6px' }}>{title}</h2>
            <p style={{ whiteSpace: 'pre-line' }}>{children}</p>
        </div>
    );
}

export default PrivacyPolicyPage;
