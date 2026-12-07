'use client';

import { useEffect, useState } from 'react';
import { X, MessageSquare, Send, Phone, Star, Tag, User, Clock, MapPin, Mail, CheckCircle, Shield, AlertTriangle } from 'lucide-react';

interface Contact {
  id: string;
  username: string;
  fullName: string;
  profilePicUrl?: string;
  isVerified: boolean;
  followerCount: number;
  followingCount: number;
  mediaCount: number;
  biography?: string;
  tags: string[];
  customFields: Record<string, any>;
  totalComments: number;
  totalDmSent: number;
  totalDmReceived: number;
  lastInteractionAt?: string;
  dmOptIn: boolean;
  whatsappNumber?: string;
  whatsappOptIn: boolean;
  telegramUserId?: string;
  rating?: number;
  ratingComment?: string;
  sourceAutomationId?: string;
  sourceCampaignId?: string;
  businessCategory?: string;
  businessEmail?: string;
  businessPhone?: string;
  sourcePostId?: string;
  sourceCommentId?: string;
  ratingSentToGoogle?: boolean;
  googleReviewUrl?: string;
}

interface ContactDetailModalProps {
  contact: Contact | null;
  onClose: () => void;
  onSendDM: (contactId: string, message: string) => void;
  onSubmitRating: (contactId: string, rating: number, comment: string, sendToGoogle: boolean) => void;
}

const tagColors = [
  'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400',
  'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400',
  'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400',
  'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400',
  'bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-400',
  'bg-pink-100 text-pink-700 dark:bg-pink-900/30 dark:text-pink-400',
  'bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400',
  'bg-cyan-100 text-cyan-700 dark:bg-cyan-900/30 dark:text-cyan-400',
];

const formatNumber = (n: number) => new Intl.NumberFormat('pt-BR').format(n);
const formatDate = (dateStr?: string) => dateStr ? new Date(dateStr).toLocaleString('pt-BR') : 'Nunca';

export function ContactDetailModal({
  contact,
  onClose,
  onSendDM,
  onSubmitRating,
}: ContactDetailModalProps) {
  const [activeTab, setActiveTab] = useState<'conversation' | 'profile' | 'rating' | 'tags'>('conversation');
  const [dmMessage, setDmMessage] = useState('');
  const [ratingValue, setRatingValue] = useState(contact?.rating || 0);
  const [ratingComment, setRatingComment] = useState(contact?.ratingComment || '');
  const [sendToGoogle, setSendToGoogle] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Close on Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  if (!contact) return null;

  const mockMessages = [
    { from: 'Bot', text: 'Oi! 👋 Obrigado pelo interesse! Enviando o link no seu direct...', time: '14:30', type: 'outbound' as const },
    { from: 'Bot', text: 'Aqui está o link para comprar! 🛍️', time: '14:30', type: 'outbound' as const, button: 'Comprar Agora' },
    { from: contact.username, text: 'Qual o prazo de entrega?', time: '14:32', type: 'inbound' as const },
    { from: 'Bot (FAQ)', text: 'Entregamos para todo Brasil! Frete grátis acima de R$ 199 📦', time: '14:32', type: 'outbound' as const },
    { from: contact.username, text: 'Perfeito! Vou comprar agora.', time: '14:33', type: 'inbound' as const },
    { from: 'Bot', text: 'Ainda com dúvidas? Responda este direct que te ajudo! 😊', time: '16:33', type: 'outbound' as const },
  ];

  const handleSubmitRating = async () => {
    if (!ratingValue) return;
    setIsSubmitting(true);
    await onSubmitRating(contact.id, ratingValue, ratingComment, sendToGoogle);
    setIsSubmitting(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="overlay" onClick={onClose} />
      <div className="bg-white dark:bg-gray-900 rounded-2xl shadow-xl max-w-4xl w-full max-h-[90vh] overflow-hidden animate-scaleIn flex flex-col">
        {/* Header */}
        <div className="p-4 border-b border-gray-200 dark:border-gray-800 flex items-center justify-between sticky top-0 bg-white dark:bg-gray-900 z-10">
          <div className="flex items-center gap-4">
            <img
              src={contact.profilePicUrl || `https://api.dicebear.com/7.x/avataaars/svg?seed=${contact.username}`}
              alt={contact.username}
              className="w-10 h-10 rounded-full"
            />
            <div>
              <h3 className="text-lg font-bold text-gray-900 dark:text-white">{contact.fullName}</h3>
              <p className="text-sm text-gray-500">@{contact.username} • {contact.isVerified && <span className="flex items-center gap-1"><CheckCircle className="w-3 h-3 text-blue-500" /> Verificado</span>}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setActiveTab('rating')}
              className="btn btn-ghost btn-sm text-yellow-600 dark:text-yellow-400"
            >
              <Star className="w-4 h-4" />
              Avaliar
            </button>
            <button
              onClick={() => onSendDM(contact.id, dmMessage || 'Olá! Tudo bem?')}
              className="btn btn-primary btn-sm"
              disabled={!dmMessage.trim()}
            >
              <Send className="w-3.5 h-3.5" />
              Enviar DM
            </button>
            <button onClick={onClose} className="btn btn-ghost btn-icon"><X className="w-5 h-5" /></button>
          </div>
        </div>

        {/* Tabs */}
        <div className="border-b border-gray-200 dark:border-gray-800 flex overflow-x-auto">
          {[
            { id: 'conversation', label: 'Conversa', icon: MessageSquare },
            { id: 'profile', label: 'Perfil', icon: User },
            { id: 'rating', label: 'Avaliação', icon: Star },
            { id: 'tags', label: 'Tags', icon: Tag },
          ].map(tab => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as typeof activeTab)}
              className={`flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
                activeTab === tab.id
                  ? 'border-pink-500 text-pink-600 dark:text-pink-400'
                  : 'border-transparent text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200'
              }`}
            >
              <tab.icon className="w-4 h-4" />
              {tab.label}
            </button>
          ))}
        </div>

        {/* Tab Content */}
        <div className="flex-1 overflow-y-auto p-6">
          {activeTab === 'conversation' && (
            <div className="space-y-4 max-h-[60vh] overflow-y-auto">
              {mockMessages.map((msg, i) => (
                <div key={i} className={`flex ${msg.type === 'outbound' ? 'justify-end' : 'justify-start'}`}>
                  <div className={`max-w-[70%] p-3 rounded-2xl ${msg.type === 'outbound' ? 'bg-blue-100 dark:bg-blue-900/30 rounded-tr-none' : 'bg-gray-100 dark:bg-gray-800 rounded-tl-none'}`}>
                    <p className="text-xs font-medium text-gray-500 dark:text-gray-400 mb-1">{msg.from}</p>
                    <p className="text-sm text-gray-900 dark:text-white">{msg.text}</p>
                    {msg.button && (
                      <button className="mt-2 px-3 py-1 bg-blue-600 text-white text-xs rounded-full">{msg.button}</button>
                    )}
                    <p className="text-xs text-gray-400 mt-1 text-right">{msg.time}</p>
                  </div>
                </div>
              ))}
              <div className="flex gap-2 mt-4 pt-4 border-t border-gray-200 dark:border-gray-800">
                <input
                  type="text"
                  value={dmMessage}
                  onChange={(e) => setDmMessage(e.target.value)}
                  placeholder="Digite uma mensagem..."
                  className="input flex-1"
                  onKeyDown={(e) => e.key === 'Enter' && dmMessage.trim() && onSendDM(contact.id, dmMessage)}
                />
                <button
                  onClick={() => dmMessage.trim() && onSendDM(contact.id, dmMessage)}
                  disabled={!dmMessage.trim()}
                  className="btn btn-primary"
                >
                  <Send className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {activeTab === 'profile' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2 space-y-6">
                <div className="card p-6">
                  <h4 className="font-semibold text-gray-900 dark:text-white mb-4 flex items-center gap-2">
                    <MessageSquare className="w-5 h-5 text-blue-600" />
                    Informações do Perfil
                  </h4>
                  <div className="space-y-3">
                    <div className="flex justify-between"><span className="text-gray-500">Seguidores</span><span className="font-medium">{formatNumber(contact.followerCount)}</span></div>
                    <div className="flex justify-between"><span className="text-gray-500">Seguindo</span><span className="font-medium">{formatNumber(contact.followingCount)}</span></div>
                    <div className="flex justify-between"><span className="text-gray-500">Posts</span><span className="font-medium">{formatNumber(contact.mediaCount)}</span></div>
                    <div className="flex justify-between"><span className="text-gray-500">Verificado</span><span className="font-medium">{contact.isVerified ? 'Sim' : 'Não'}</span></div>
                    <div className="flex justify-between"><span className="text-gray-500">Bio</span><span className="font-medium truncate max-w-[200px]">{contact.biography || '—'}</span></div>
                    {contact.businessCategory && <div className="flex justify-between"><span className="text-gray-500">Categoria</span><span className="font-medium">{contact.businessCategory}</span></div>}
                    {contact.businessEmail && <div className="flex justify-between"><span className="text-gray-500">Email</span><span className="font-medium">{contact.businessEmail}</span></div>}
                    {contact.businessPhone && <div className="flex justify-between"><span className="text-gray-500">Telefone</span><span className="font-medium">{contact.businessPhone}</span></div>}
                  </div>
                </div>

                <div className="card p-6">
                  <h4 className="font-semibold text-gray-900 dark:text-white mb-4 flex items-center gap-2">
                    <Zap className="w-5 h-5 text-pink-600" />
                    Engajamento
                  </h4>
                  <div className="space-y-3">
                    <div className="flex justify-between"><span className="text-gray-500">Comentários</span><span className="font-medium">{formatNumber(contact.totalComments)}</span></div>
                    <div className="flex justify-between"><span className="text-gray-500">DMs Enviadas</span><span className="font-medium text-blue-600">{formatNumber(contact.totalDmSent)}</span></div>
                    <div className="flex justify-between"><span className="text-gray-500">DMs Recebidas</span><span className="font-medium text-green-600">{formatNumber(contact.totalDmReceived)}</span></div>
                    <div className="flex justify-between"><span className="text-gray-500">Última Interação</span><span className="font-medium">{formatDate(contact.lastInteractionAt)}</span></div>
                  </div>
                </div>

                <div className="card p-6">
                  <h4 className="font-semibold text-gray-900 dark:text-white mb-4 flex items-center gap-2">
                    <Phone className="w-5 h-5 text-green-500" />
                    Canais Externos
                  </h4>
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2"><MessageSquare className="w-5 h-5 text-gray-400" /><span className="text-gray-500">DM Instagram</span></div>
                      <span className={`badge ${contact.dmOptIn ? 'badge-success' : 'badge-gray'}`}>{contact.dmOptIn ? 'Opt-in Ativo' : 'Opt-in Inativo'}</span>
                    </div>
                    {contact.whatsappNumber && (
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2"><Phone className="w-5 h-5 text-green-500" /><span className="text-gray-500">WhatsApp</span></div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-sm">{contact.whatsappNumber}</span>
                          <span className={`badge ${contact.whatsappOptIn ? 'badge-success' : 'badge-gray'}`}>{contact.whatsappOptIn ? 'Opt-in' : 'Sem opt-in'}</span>
                        </div>
                      </div>
                    )}
                    {contact.telegramUserId && (
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2"><Send className="w-5 h-5 text-blue-500" /><span className="text-gray-500">Telegram</span></div>
                        <span className="font-mono text-sm">@{contact.telegramUserId}</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="space-y-6">
                <div className="card p-6">
                  <h4 className="font-semibold text-gray-900 dark:text-white mb-4 flex items-center gap-2">
                    <Tag className="w-5 h-5 text-purple-600" />
                    Tags ({contact.tags.length})
                  </h4>
                  <div className="flex flex-wrap gap-2">
                    {contact.tags.map((tag, i) => (
                      <span key={i} className={`badge ${tagColors[i % tagColors.length]}`}>#{tag}</span>
                    ))}
                    {contact.tags.length === 0 && <p className="text-gray-500 text-sm">Nenhuma tag</p>}
                  </div>
                </div>

                <div className="card p-6">
                  <h4 className="font-semibold text-gray-900 dark:text-white mb-4 flex items-center gap-2">
                    <Shield className="w-5 h-5 text-orange-600" />
                    Origem
                  </h4>
                  <div className="space-y-2">
                    {contact.sourceAutomationId && (
                      <div className="flex items-center gap-2">
                        <Bot className="w-4 h-4 text-purple-500" />
                        <span className="text-sm">Automação #{contact.sourceAutomationId}</span>
                      </div>
                    )}
                    {contact.sourceCampaignId && (
                      <div className="flex items-center gap-2">
                        <Target className="w-4 h-4 text-blue-500" />
                        <span className="text-sm">Campanha #{contact.sourceCampaignId}</span>
                      </div>
                    )}
                    {contact.sourcePostId && (
                      <div className="flex items-center gap-2">
                        <FileText className="w-4 h-4 text-green-500" />
                        <span className="text-sm">Post {contact.sourcePostId}</span>
                      </div>
                    )}
                    {contact.sourceCommentId && (
                      <div className="flex items-center gap-2">
                        <MessageSquare className="w-4 h-4 text-pink-500" />
                        <span className="text-sm">Comentário {contact.sourceCommentId}</span>
                      </div>
                    )}
                  </div>
                </div>

                <div className="card p-6">
                  <h4 className="font-semibold text-gray-900 dark:text-white mb-4 flex items-center gap-2">
                    <Settings className="w-5 h-5 text-gray-500" />
                    Campos Personalizados
                  </h4>
                  <div className="space-y-2">
                    {Object.entries(contact.customFields).map(([key, value]) => (
                      <div key={key} className="flex justify-between text-sm">
                        <span className="text-gray-500 capitalize">{key.replace('_', ' ')}</span>
                        <span className="font-medium">{value}</span>
                      </div>
                    ))}
                    {Object.keys(contact.customFields).length === 0 && <p className="text-gray-500 text-sm">Nenhum campo personalizado</p>}
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'rating' && (
            <div className="max-w-xl mx-auto space-y-6">
              <div className="card p-6">
                <h4 className="font-semibold text-gray-900 dark:text-white mb-4 text-center">Avaliar Atendimento</h4>
                <div className="flex items-center justify-center gap-2 mb-6">
                  {[1, 2, 3, 4, 5].map(star => (
                    <button
                      key={star}
                      onClick={() => setRatingValue(star)}
                      className={`p-1 rounded transition-transform hover:scale-110 ${ratingValue >= star ? 'text-yellow-400' : 'text-gray-300 dark:text-gray-600'}`}
                      aria-label={`${star} estrela${star > 1 ? 's' : ''}`}
                    >
                      <Star className={`w-8 h-8 ${ratingValue >= star ? 'fill-current' : ''}`} />
                    </button>
                  ))}
                </div>
                <p className="text-center text-gray-500 mb-4">{ratingValue > 0 ? `Sua nota: ${ratingValue} estrela${ratingValue > 1 ? 's' : ''}` : 'Clique nas estrelas para avaliar'}</p>

                <div>
                  <label className="label">Comentário (opcional)</label>
                  <textarea
                    className="input min-h-[100px]"
                    placeholder="Conte como foi sua experiência..."
                    value={ratingComment}
                    onChange={(e) => setRatingComment(e.target.value)}
                  />
                  <p className="text-xs text-gray-500 mt-1">Mínimo 10 caracteres para envio ao Google</p>
                </div>

                <label className="flex items-center gap-2 cursor-pointer mt-4">
                  <input
                    type="checkbox"
                    className="w-4 h-4 rounded border-gray-300 text-pink-600 focus:ring-pink-500"
                    checked={sendToGoogle}
                    onChange={(e) => setSendToGoogle(e.target.checked)}
                    disabled={ratingValue !== 5 || ratingComment.length < 10}
                  />
                  <span className="text-sm text-gray-700 dark:text-gray-300">
                    Enviar para Google Reviews (apenas 5★ com comentário ≥ 10 chars)
                  </span>
                </label>

                {ratingValue === 5 && ratingComment.length >= 10 && sendToGoogle && (
                  <div className="mt-3 p-3 bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 rounded-lg">
                    <p className="text-sm text-green-800 dark:text-green-200 flex items-center gap-1">
                      <CheckCircle className="w-4 h-4" />
                      Esta avaliação será enviada para o Google após aprovação da empresa
                    </p>
                  </div>
                )}

                <button
                  onClick={handleSubmitRating}
                  disabled={!ratingValue || isSubmitting}
                  className="btn btn-primary w-full mt-4"
                >
                  {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                  {isSubmitting ? 'Enviando...' : 'Enviar Avaliação'}
                </button>
              </div>

              {contact.rating && (
                <div className="card p-6">
                  <h4 className="font-semibold text-gray-900 dark:text-white mb-4">Avaliação Atual</h4>
                  <div className="flex items-center justify-center gap-1 mb-3">
                    {[1, 2, 3, 4, 5].map(star => (
                      <Star
                        key={star}
                        className={`w-6 h-6 ${star <= (contact.rating || 0) ? 'fill-yellow-400 text-yellow-400' : 'text-gray-300 dark:text-gray-600'}`}
                      />
                    ))}
                  </div>
                  <p className="text-center text-gray-500">{contact.ratingComment || 'Sem comentário'}</p>
                  {contact.ratingSentToGoogle && (
                    <div className="mt-3 p-3 bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 rounded-lg">
                      <p className="text-sm text-blue-800 dark:text-blue-200 flex items-center center gap-1 justify-center">
                        <ExternalLink className="w-4 h-4" />
                        Enviada para Google: <a href={contact.googleReviewUrl} target="_blank" rel="noopener noreferrer" className="underline">Ver no Google</a>
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {activeTab === 'tags' && (
            <div className="max-w-xl mx-auto">
              <div className="card p-6">
                <h4 className="font-semibold text-gray-900 dark:text-white mb-4">Gerenciar Tags</h4>
                <div className="flex flex-wrap gap-2 mb-4">
                  {contact.tags.map((tag, i) => (
                    <span key={i} className={`badge ${tagColors[i % tagColors.length]} flex items-center gap-1`}>
                      #{tag}
                      <button className="ml-1 hover:opacity-70"><X className="w-3 h-3" /></button>
                    </span>
                  ))}
                </div>
                <div className="flex gap-2">
                  <input type="text" className="input flex-1" placeholder="Nova tag..." />
                  <button className="btn btn-primary"><Plus className="w-4 h-4" /> Adicionar</button>
                </div>
                <p className="text-xs text-gray-500 mt-2">Sugestões: lead-quente, lead-morno, lead-frio, cliente, vip, parceria, influencer, spam</p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

import { Zap, Target, FileText, Settings, Bot, Plus, Loader2, ExternalLink } from 'lucide-react';